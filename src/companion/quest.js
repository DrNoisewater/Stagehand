/**
 * 4.64: Stagehand's own app on the Quest. No browser, no page: it opens straight into VR, finds Stagehand on the
 * computer by itself, and until it has, one card says to open it there. Everything you see is the same as in the
 * browser (vr.js); this is only what the page around it did: the link, the pairing, and leaving.
 *
 * The computer's copy of these files is taken over the app's own when it's newer (boot.js starts the right one), so
 * a new Stagehand brings the headset along: before anything shows if it can, else in place, the moment nothing is
 * going on. A copy that gets no picture out makes way for the app's own again, and the computer is told (pictures.js).
 */
import { songPos } from './clock.js';
import { PcLink } from './link.js';
import { PcFinder } from './findpc.js';
import { HeadAudio } from './headaudio.js';
import { hex, mac, nonce, sha256 } from './handshake.js';
import { Pictures } from './pictures.js';
import { createStage } from './vr.js';

const KEY = 'stagehand.quest';
const NOTE = 'stagehand.boot'; // boot.js's own notes
const FIRST = 2500; // ms the computer gets to answer before anything is shown
const COMING = 8000; // ms its newer files get to arrive, once it has
const CALM = 15000; // ms since you last played (or set something up) before newer files are gone over to
const BLIP = 2500; // ms a link may drop for without a word (the song stops, the sign says so)
const PATIENT = 20000; // ms of looking before the card says what else it could be
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function load(key = KEY) {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') || {};
  } catch (_) {
    return {};
  }
}

/** What went wrong, for Stagehand's log on the computer: the words, and the first few places it went through. */
function says(e) {
  const words = e && e.message ? `${e.name || 'Error'}: ${e.message}` : String(e || '');
  const at = String((e && e.stack) || '').split('\n').map((l) => l.trim()).filter((l) => /^at |@/.test(l)).slice(0, 5);
  return [words, ...at].join(' | ').slice(0, 900);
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
  // this copy came from the computer: the app's own is there to go back to (boot.js notes which one it's trying)
  const spare = (load(NOTE).trying || {}).hash === boot.code.hash;
  const tookOver = globalThis.__tookOver === true; // (from another copy, in the middle of things)
  globalThis.__tookOver = false;
  // which app this is: stamped in when it's built (quest/stage.js). Apps from before the stamp have none, and say that
  const built = Promise.resolve().then(() => fetch('/built.json')).then((r) => r.json()).catch(() => null);
  let stage = null;
  let arOk = false;
  let mine = ''; // our question to the computer, this time
  let shown = false; // the scene is up, or another copy is taking over
  let over = false; // this copy is done
  let coming = 0; // newer files were asked for (when)
  let next = null; // the newer copy that's put by, ready to go over to
  let busyAt = -Infinity; // when something was last going on that mustn't be cut short
  let exited = null; // what's waiting for the headset to let go of this copy
  let giveUp = () => {};
  let since = performance.now(); // looking since
  let was = false; // it has been linked, since the app opened
  let typed = '';
  let wrong = '';
  let asks = false; // the computer wants the code
  let answered = false; // the computer has said all there is to know before the first picture
  const settled = () => ((coming = 0), (answered = true));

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
      // (which copy this is, which is put by, and which didn't work here: Settings on the computer shows how it stands)
      l.send({ type: 'hello', id: saved.id || null, nonce: mine, name: 'Meta Quest app', code: boot.code.hash, next, bad: boot.bad || null });
    },
    on: heard,
  });
  const send = (m) => link.send(m);
  const headAudio = new HeadAudio({ clock: link.clock, send });

  /** Tells the computer how this copy is doing. That it's broken is kept until the computer is there to hear it. */
  function tell(is, e) {
    const m = { type: 'copy', is, hash: boot.code.hash, why: says(e) };
    if (link.paired && link.proven) send(m);
    else if (is === 'broken') (saved.told = m), save();
  }
  const told = new Set();
  let last = null; // the last thing that went wrong
  /** Something went wrong: said once each, and not without end. */
  function trouble(e) {
    last = e;
    const why = says(e);
    if (over || told.has(why) || told.size > 7) return;
    told.add(why);
    console.error(`Stagehand ${boot.code.hash}: ${why}`);
    tell('trouble', e);
  }

  function heard(what, m) {
    if (over) return;
    if (what === 'sound') return headAudio.onSong(m);
    if (what === 'key') return void (stage && stage.pianoKey(m));
    if (what === 'drumhit') return void (stage && stage.drumHit(m));
    if (what === 'voice') return void headAudio.onVoice(m).catch(() => {});
    if (what === 'lost') {
      asks = false;
      coming = 0;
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
    built.then((b) => b && !over && link.proven && send({ type: 'about', app: b.app || null, shell: b.shell || 1 }));
    if (stage) stage.link(true);
    if (saved.told) {
      send(saved.told);
      delete saved.told;
      save();
    }
    if (m.code && m.code !== boot.code.hash && m.code !== boot.bad && m.code !== next) {
      coming = performance.now();
      send({ type: 'code', have: boot.code.files });
    } else settled();
  }
  /** The computer's own, newer files: put by, and gone over to as soon as that disturbs nothing. */
  function newer(m) {
    if (!link.proven || m.mac !== mac(saved.key || '', `code|${mine}|${m.body}`)) return settled();
    let code = null;
    try {
      code = JSON.parse(m.body);
    } catch (_) {}
    if (!code || code.hash === boot.code.hash) return settled();
    boot.keep(code).then(
      () => {
        if (over) return;
        next = code.hash;
        if (!shown) return moveOn();
        settled();
      },
      (e) => (trouble(new Error(`Newer files couldn’t be kept: ${e && e.message}`)), settled())
    );
  }

  /** This copy lets go of everything, so another can have the headset. → whether the headset let go of it too. */
  async function leave() {
    over = shown = true;
    clearInterval(watch);
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onError);
    const s = stage;
    let free = true;
    if (s) {
      free = await Promise.race([new Promise((r) => ((exited = () => r(true)), s.exit())), pause(4000)]);
      stage = null;
      try {
        s.stop();
        s.dispose();
      } catch (e) {
        console.warn(`Tidying up: ${e && e.message}`);
      }
    }
    link.stop();
    link.songs = link.sheets = [];
    link.chart = link.state = null;
    if (headAudio.ctx) headAudio.ctx.close().catch(() => {});
    await pause(80);
    return !!free;
  }
  /** Over to the newer copy, here and now. (Should the headset not let go of this one, the app closes: it's there at the next start.) */
  async function moveOn() {
    if (over) return;
    const up = !!stage;
    if (await leave()) (globalThis.__tookOver = up), await boot.restart();
    else boot.quit();
  }
  /** No picture comes out of this copy: a newer one if there is one, or else the app's own again (boot.js, when start() fails). */
  async function stuck(e) {
    const why = e || last || new Error('No picture came');
    const clean = tookOver && spare && !next && !e && !last;
    tell(clean ? 'trouble' : 'broken', why);
    if (next) return moveOn();
    if (!spare) return; // (this is the app's own: it goes on trying)
    // nothing went wrong in this copy itself: it may only be how it took over. The app closes, and it gets a clean start
    if (clean) return boot.quit();
    await leave();
    giveUp(why);
  }
  /** Nothing is going on that going over to newer files would cut short. */
  const calm = () => performance.now() - busyAt > CALM;
  const session = () => (stage && stage.inVr && stage.renderer.xr.getSession()) || null;
  const seen = () => (session() || {}).visibilityState === 'visible';

  /** What stands between you and your songs: null when nothing does. */
  function waiting() {
    if (link.paired && link.proven) return (coming || next) && calm() ? { kind: 'new' } : null;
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

  let watch = null;
  const onError = (e) => trouble(e.reason || e.error || e.message);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onError);

  link.start();
  // the computer first, if it's one we know: whatever it has that's newer is what you'll see
  const from = performance.now();
  while (saved.id && !answered && !shown && performance.now() - from < (coming ? COMING : FIRST)) await pause(40);
  if (shown) return;
  shown = true;
  const broken = new Promise((_, no) => (giveUp = no));
  try {
    await show();
  } catch (e) {
    if (over) return;
    tell('broken', e);
    await leave(); // (boot.js goes back to the app's own copy)
    throw e;
  }
  if (spare) await broken; // (for as long as it runs, it can still turn out not to work)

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
      onTrouble: trouble, // (what it got over by itself)
      // Leave VR leaves the app; ended any other way, it opens again
      onExit: ({ cut } = {}) => (exited ? exited() : cut ? setTimeout(enter, 300) : boot.quit()),
    });
    const pictures = new Pictures({ drawn: () => stage.stats.total, seen, onTrouble: trouble, onStuck: stuck });
    const { renderer } = stage;
    const loop = renderer.setAnimationLoop;
    renderer.setAnimationLoop = (frame) => loop.call(renderer, frame && pictures.around(frame));
    stage.start();
    // boot.js counts the starts that never got going. This one has, or nobody's looking: it doesn't count
    let unseen = performance.now();
    let clear = false;
    let nextAt = 0;
    watch = setInterval(() => {
      const now = performance.now();
      pictures.look();
      if (over) return;
      if (seen()) unseen = now;
      if (!clear && (pictures.good || now - unseen > 10000)) (clear = true), boot.fine();
      if (coming && now - coming > COMING) trouble(new Error('Newer files never came')), settled();
      if (stage.busy) busyAt = now;
      if (next && calm() && seen()) nextAt = nextAt || now;
      else nextAt = 0;
      if (nextAt && now - nextAt > 900) moveOn(); // (the card that says so has been up for a moment)
    }, 250);
    let tries = 0;
    async function enter() {
      if (over) return;
      try {
        await stage.enter(arOk && stage.prefs.passthrough ? 'ar' : 'vr');
        tries = 0;
      } catch (e) {
        // (the headset isn't ready for it yet: it's just been put on)
        console.warn(`VR didn’t start: ${e && e.message}`);
        if (tries === 4) trouble(new Error(`VR didn’t start: ${e && e.message}`));
        if (++tries < 40) setTimeout(enter, Math.min(3000, 250 * tries));
      }
    }
    globalThis.__quest = { link, finder, headAudio, stage, waiting, pictures, code: boot.code.hash, songPos: () => songPos(link.state, link.clock.pcNow()) }; // (for tests)
    headAudio.unlock().catch(() => {});
    await enter();
  }
}
