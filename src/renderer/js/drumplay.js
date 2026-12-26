/**
 * Drums on the highway: the song's drum part on a road of its own (drumroad.js), played on a USB kit, a game kit, the
 * computer's keys or by touch (kitinput.js). highway.js asks it to step in and out, like the piano (keys.js).
 *
 * The part: read off the song's drums stem the first time (services/drumparts.js, engine/stagehand_drums.py), then saved
 * next to the piano parts, so it opens straight away. Levels, easy reading, hands and scoring: drumlevels.js.
 *
 * Until you join in, the song's own drummer plays and every note lights by itself. Your first hit makes it yours: the
 * drums in the song step aside, Stagehand's kit plays what your level leaves out, and you're scored from there.
 *
 * With a real kit you stay on the stool: two kicks start a stopped song, a pad it doesn't know asks what it is, it asks
 * once whether you hear your kit's own sound, and it can line up hits that always land early or late. While the song is
 * stopped its questions can be answered by hitting a drum.
 *
 * 'drum-part' is sent to the window when a song's part state changes (drumPartState), for the song's page.
 */
import { api } from './api.js';
import { h, icon, showMenu, toast, modal, stemsLeft } from './ui.js';
import { want } from './pick.js';
import { state } from './store.js';
import { readStem } from './stemformat.js';
import { createDrumRoad } from './drumroad.js';
import { kitInput } from './kitinput.js';
import { drumSound } from './drumsound.js';
import { PIECES, LANES, pieceOf } from './kitpieces.js';
import { LEVELS, LIMBS, levelOf, makeSong, setPart, sticking, toughest, DrumJudge, feel, kickStart, timingOff, lineUp, cardAnswer } from './drumlevels.js';

export { drumSound };

export const REV = 1; // raise it when the reader gets noticeably better: every part it read is then read again when it's next opened (a chart someone made stays)
const KEY = 'stagehand.drumkit';
const DEF = { level: 'easy', limbs: 'all', read: true, count: true, names: true, hands: false, aside: true, online: true, shift: {}, offered: {} };
const ALONE = 8; // seconds without a hit before the song's own drummer takes over again

function readPrefs() {
  try {
    return { ...DEF, ...(JSON.parse(localStorage.getItem(KEY) || '{}') || {}) };
  } catch (_) {
    return { ...DEF };
  }
}

// ------------------------------------------------------ which songs have a part --
let had = null; // songs with a saved part
let saved = new Set(); // ...and with one an older reader wrote: a chart someone made in it stays good for ever
let listed = null;
const making = new Set();
const tell = (songId) => window.dispatchEvent(new CustomEvent('drum-part', { detail: { songId } }));
function list() {
  if (!listed)
    listed = (api.pianoparts ? api.pianoparts.list() : Promise.resolve([])).then((l) => {
      const mine = (l || []).filter((f) => f.kind === 'drums');
      saved = new Set(mine.map((f) => f.id));
      had = new Set(mine.filter((f) => f.rev === REV).map((f) => f.id));
    }).catch(() => (had = new Set()));
  return listed;
}
/** '' no part yet, 'making' it's being read, 'ready'. */
export async function drumPartState(songId) {
  await list();
  return making.has(songId) ? 'making' : had.has(songId) ? 'ready' : '';
}

/** beats(): the song's beats [{ t, m }]. watching(): Watch is on. onShow(on): drums came on or went away. calm(): less movement. */
export function createDrums({ root, stage, R3, HX, repeat, beats, watching = () => false, onShow = () => {}, calm = () => false }) {
  const road = createDrumRoad({ R3, HX, calm });
  const chip = h('button.hw-chip.hw-more.hw-drums-chip', { type: 'button', hidden: true, 'aria-haspopup': 'menu', title: 'Your drums: level, hands and feet, reading, sound, kit' });
  const title = h('b', { text: 'Reading the drums' });
  const says = h('span');
  const fill = h('i');
  const bar = h('div.dp-bar', null, fill);
  const go = h('button.btn', { type: 'button', text: 'Play without the notes' });
  const again = h('button.btn', { type: 'button', text: 'Try again', hidden: true });
  const wait = h('div.hw-status.dp-wait', { hidden: true, role: 'status' }, h('div.hw-st-box', null, h('div.dp-kit', { 'aria-hidden': 'true' }, ...PIECES.map((p, i) => h('i', { style: { '--c': p.hex, '--i': i } }))), title, says, bar, h('div.dp-foot', null, again, go)));
  const badge = h('div.dp-badge', { hidden: true, role: 'status' });
  // how it's going, in the corner: your score, your streak, and each hit on a line from early to late
  const acc = h('b.dp-acc');
  const run = h('b.dp-run');
  const meter = (name) => {
    const box = h('div.dp-meter', null, h('span', { text: name }), h('div.dp-line'), h('em'));
    return { box, line: box.children[1], says: box.children[2] };
  };
  const hands = meter('Hands');
  const feet = meter('Kick');
  const nums = h('div.dp-nums', null, acc, h('span', null, run, ' in a row'));
  const ask = h('div.dp-prompt', { hidden: true, role: 'status' });
  const hud = h('div.dp-hud', { hidden: true }, ask, nums, hands.box, feet.box);
  const card = h('div.dp-card', { hidden: true, role: 'dialog' });
  root.append(wait, badge, hud, card);

  let prefs = readPrefs();
  const S = {
    song: null, // the song on the highway
    on: false,
    open: false,
    raw: null, // its drum part, as saved: { notes, read?, by?, from? }
    part: null, // its drum part, on its beats, at the level picked (drumlevels.js)
    judge: null,
    loading: false,
    held: false, // the song waits for the part, and this paused it
    hold: false,
    own: null, // the song you want read by Stagehand, though there's a chart for it
    noChart: null, // the song there's no chart for (asked just now)
    asked: null, // the same, when the site did answer: it isn't asked again
    stemsFirst: false, // the song has to be split before its part can be read
    coming: null, // how that's going, when no other card says so: { state, progress, … }
    clicked: false, // you've just picked the drums: a split you stopped earlier is asked for again
    failed: '',
    why: '', // what needStems said, when there'll be no split
    token: 0,
    vis: 0,
    at: 0, // performance.now() of the last frame
    speed: 1,
    playing: false,
    lit: 0, // notes that lit by themselves, up to here
    mine: false, // you've joined in
    lastHit: -99, // when you last hit something (real seconds)
    filled: 0, // what the level leaves out has been played up to here
    words: [],
    slips: new Map(), // bar → misses
    secs: 0,
    since: 0,
    slowest: 1,
    best: undefined,
    result: null,
    news: null, // how the reading is going
    sent: null,
    prompt: '', // "Kick twice to start", while it would
    kick: null, // the last kick while stopped, in ms
    counting: null, // the count-in: { timer, clicks, at }
    kit: '', // the kit you've really played on; until then the computer keys are drums too
    keyAt: -1e9, // performance.now() of the last drum on the computer keys
    over: 0, // performance.now() when the song ended, 0 once it plays again
    offsets: [], // how early or late this song's kit hits were, in ms
    advice: null, // { dev, ms }: your kit lands this far off
  };
  const live = () => S.on && S.open;
  const now = () => performance.now() / 1000;
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch (_) {}
  };
  const setPref = (k, v) => {
    prefs = { ...readPrefs(), [k]: v };
    save();
    if (k === 'level' || k === 'limbs' || k === 'hands') pick();
    paintChip();
  };
  const track = () => (stage.stems().includes('drums') ? stage.trackIndex('drums') : -1);

  // ------------------------------------------------------------ the part --
  function pick() {
    if (!S.part) return;
    log(false);
    setPart(S.part, levelOf(prefs.level), prefs.limbs);
    if (prefs.hands) sticking(S.part.notes);
    else for (const n of S.part.notes) n.h = '';
    S.judge = new DrumJudge(S.part.notes);
    S.slips.clear();
    S.sent = null;
    S.offsets = [];
    from(S.vis);
  }
  /** Carry on from t: a jump, a repeat, or a new part. */
  function from(t) {
    if (S.judge) S.judge.rewind(t);
    S.lit = after(S.part ? S.part.notes : [], t);
    S.filled = t;
  }
  function after(list, t) {
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (list[m].t < t) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
  /**
   * The part to play. A chart someone made that fits the song (chart: true) is the one, unless you picked what Stagehand
   * hears for this song (use: 'read'). A chart that fits only in places (read, but no chart: true) is there to be picked.
   */
  const reads = (part) => !!part.read && (part.use || (part.chart ? 'chart' : 'read')) === 'read';
  function take(part) {
    S.raw = part;
    S.part = makeSong(reads(part) ? part.read : part.notes, beats() || [], stage.engine.duration || part.seconds);
    pick();
  }

  /** The song is held until its part is there (being split for it, or being read). */
  const holding = () => S.hold && (S.loading || S.stemsFirst);
  const WHY = {
    engine: 'The drums are read from the split song, and the splitter isn’t set up yet.',
    stopped: 'Splitting the song was stopped, so its drums can’t be read yet.',
    failed: 'The song couldn’t be split, so its drums can’t be read.',
    no: 'This song’s sound wasn’t found, so it can’t be split.',
  };
  const keep = (song, part) => api.pianoparts.put(song.id, 'drums', REV, part).then(() => (had.add(song.id), saved.add(song.id))).catch(() => {});
  /** A chart someone made that fits this song, or null. Nothing has to be split for it. */
  async function findChart(song) {
    if (prefs.online === false || !api.drumparts.chart) return { part: null, sure: false };
    const r = await api.drumparts.chart(song.id).catch(() => null);
    return r && r.part && Array.isArray(r.part.notes) && r.part.notes.length ? r : { part: null, sure: !!(r && r.sure) };
  }
  /**
   * Get the song's drum part, always in this order: the saved one; else a chart someone made that fits this recording
   * (a few seconds, nothing split or read); else Stagehand reads it: the song is split if it isn't yet, and the part is
   * read from the drums stem, straight away. The song waits for the whole part, behind a card that says so, as
   * the piano's does: notes never turn up halfway through. Only a song you chose to play without them is left alone.
   */
  async function prepare({ fresh = false } = {}) {
    const song = S.song;
    const token = ++S.token;
    const gone = () => token !== S.token;
    const again = fresh || S.clicked;
    S.clicked = S.stemsFirst = false;
    S.coming = null;
    S.failed = '';
    S.news = null;
    S.loading = true;
    S.hold = false;
    if (fresh) S.noChart = null;
    let own = S.own === song.id; // you asked for what Stagehand hears in it
    paint();
    /** Shown while it's looked for; the song waits (picked just now: it stops for it. By itself this never stops a song). */
    const look = async () => {
      S.hold = again || !stage.engine.playing;
      S.news = { message: 'Looking for a chart that fits this song' };
      paint();
      return findChart(song);
    };
    try {
      await list();
      if (gone()) return;
      if (!fresh && !own && saved.has(song.id)) {
        const f = await api.pianoparts.get(song.id, 'drums').catch(() => null);
        if (gone()) return;
        if (f && f.value && f.value.chart && f.rev !== REV) {
          // the chart stays; what an older reader heard is read again when it's wanted
          const { read, use, ...part } = f.value;
          await keep(song, part);
          if (gone()) return;
          if (use !== 'read') {
            take(part);
            return done();
          }
          S.raw = part;
          S.own = song.id;
          own = true;
        } else if (f && f.value && f.rev === REV && Array.isArray(f.value.notes)) {
          let part = f.value;
          if (!part.chart && !part.asked && prefs.online !== false) {
            // read before charts came first: is there one? (asked once)
            const c = await look();
            if (gone()) return;
            if (c.part) part = { ...c.part, read: part.read || part.notes };
            else if (c.sure) part = { ...part, asked: true };
            if (part !== f.value) await keep(song, part);
            if (gone()) return;
          }
          take(part);
          return done();
        }
      }
      if (!own && prefs.online !== false && S.noChart !== song.id) {
        const c = await look();
        if (gone()) return;
        if (c.part) {
          await keep(song, c.part);
          tell(song.id);
          if (gone()) return;
          take(c.part);
          toast({ title: 'Someone has charted this song', message: `Your drum part is ${c.part.by ? `by ${c.part.by}, ` : ''}from ${c.part.from}.`, kind: 'info' });
          return done();
        }
        if (S.raw && S.raw.chart) {
          // asked for again, but it isn't to be had now: the one you have stays
          take(S.raw);
          return done();
        }
        S.noChart = song.id;
        S.asked = c.sure ? song.id : null;
        S.news = {};
      }
      const need = await stage.needStems({ must: true, again });
      if (gone()) return;
      if (need === 'coming') {
        const info = stage.loadInfo();
        S.loading = false;
        S.stemsFirst = true; // split() brings us back here
        S.coming = info.waiting ? null : info.coming || { state: 'queued' };
        if (S.coming) S.hold = again || !stage.engine.playing;
        else S.hold = S.held = false; // (the splitter's card holds the song, and starts it)
        return paint();
      }
      if (need !== 'ready') {
        S.loading = false;
        if (chartInstead(WHY[need] || WHY.no)) return;
        S.stemsFirst = true;
        S.failed = WHY[need] || WHY.no;
        S.why = need;
        release();
        return paint();
      }
      const st = await api.stems.status(song.id).catch(() => null);
      if (gone()) return;
      const stem = st && st.state === 'ready' && Array.isArray(st.stems) ? st.stems.find((x) => x.name === 'drums') : null;
      if (!stem || !stem.url) {
        S.loading = false;
        S.failed = 'This song’s stems have no drums in them.';
        release(); // nothing to wait for: the song plays without them
        return paint();
      }
      S.hold = again || !stage.engine.playing; // (picked just now: the song stops for it. By itself this never stops a song)
      making.add(song.id);
      tell(song.id);
      S.news = { message: 'Opening the drums' };
      paint();
      const d = await readStem(stem.url, stage.engine.sampleRate || 44100);
      if (gone()) return;
      const pcm = new Int16Array(d.frames * 2);
      for (let i = 0; i < d.frames; i++) (pcm[i * 2] = d.l[i]), (pcm[i * 2 + 1] = d.r[i]);
      let part = await api.drumparts.write(song.id, { rate: d.rate, pcm: pcm.buffer, online: prefs.online !== false && !own });
      if (!part || !Array.isArray(part.notes)) throw new Error('nothing came back');
      making.delete(song.id);
      if (own && S.raw && S.raw.chart) part = { ...S.raw, read: part.notes, use: 'read' };
      else if (S.asked === song.id && !own) part = { ...part, asked: true };
      if (own) S.own = null;
      await keep(song, part);
      tell(song.id);
      if (gone()) return;
      take(part);
      if (!part.notes.length) S.failed = 'There are no drums in this song.';
      done();
    } catch (e) {
      making.delete(song.id);
      tell(song.id);
      if (gone()) return;
      console.warn('drum part:', e);
      S.loading = false;
      if (chartInstead(/cancel/i.test(e.message) ? 'Stopped' : e.message)) return;
      S.failed = /cancel/i.test(e.message) ? 'Stopped.' : `The drum part couldn’t be read: ${e.message}`;
      release(false);
      paint();
    }
  }
  /** Your own reading of a song with a chart didn't work out: the chart it is. */
  function chartInstead(why) {
    if (!S.raw || S.own !== S.song.id) return false;
    S.own = null;
    toast({ title: 'Still on the chart', message: why, kind: 'info' });
    take(S.raw);
    done();
    return true;
  }
  function done() {
    S.loading = false;
    S.news = null;
    release();
    paint();
  }
  function release(play = true) {
    S.hold = false;
    if (!S.held) return;
    S.held = false;
    if (play && live() && !stage.engine.playing) stage.toggle();
  }
  const heard = (n) => {
    if (!S.song || !n || n.songId !== S.song.id || !S.loading) return;
    S.news = n;
    paint();
  };
  if (api.on) api.on('drumparts:update', heard);
  go.onclick = () => {
    go.blur();
    if (S.failed) S.stemsFirst = false; // (you've seen it: it doesn't come back over the song)
    S.failed = '';
    S.hold = S.held = false;
    if (!stage.engine.playing) stage.toggle();
    paint();
  };
  again.onclick = () => {
    again.blur();
    prepare({ fresh: true });
  };

  /** The card while the part is read, or why it couldn't be. */
  function paint() {
    paintChip();
    const splitting = !!(S.stemsFirst && S.coming && !S.failed);
    const reading = splitting || (S.loading && (S.hold || S.news));
    // playing on without the notes: only a small line says it's still being read
    const small = reading && !S.hold;
    wait.hidden = !(live() && ((reading && !small) || S.failed));
    badge.hidden = !(live() && small);
    if (!live()) return;
    const n = splitting ? S.coming : S.news || {};
    const p = n.state === 'running' && n.progress > 0 ? Math.min(1, n.progress) : null;
    title.textContent = S.failed ? 'No drum part' : splitting ? 'Splitting the song' : /^Looking/.test(n.message || '') ? 'Getting the drums' : n.download ? 'Getting the drum reader' : 'Reading the drums';
    const at = p !== null ? ` · ${Math.floor(p * 100)}%` : '';
    const left = splitting && p !== null ? stemsLeft(n) : '';
    says.textContent = S.failed || (splitting ? `Its drum part comes straight after${at}${left ? ` · ${left}` : ''}` : `${n.message || 'Getting started'}${at}`);
    badge.textContent = `${splitting ? 'Splitting the song' : /^Looking/.test(n.message || '') ? 'Getting the drums' : 'Reading the drums'}${at || '…'}`;
    bar.hidden = !!S.failed;
    bar.classList.toggle('busy', p === null);
    fill.style.width = p === null ? '' : `${Math.round(p * 1000) / 10}%`;
    wait.classList.toggle('bad', !!S.failed);
    again.hidden = !S.failed;
    again.textContent = S.stemsFirst && S.why === 'engine' ? 'Set it up' : 'Try again';
    go.textContent = S.failed ? 'Play the song' : 'Play without the notes';
  }

  // ------------------------------------------------------------ playing --
  const covering = () => !S.mine || watching();
  /** The song is about to start by itself: does it wait for its drum part? (It starts when that's ready, see release.) */
  const holds = () => {
    if (!live() || !(S.loading || holding())) return false;
    return (S.held = true);
  };

  /** The song's own drums step aside while you play, and come back when you stop. */
  function aside(on) {
    const i = track();
    if (i > 0 && stage.engine.setAside) stage.engine.setAside(i, on && prefs.aside && stage.engine.mode === 'stems' ? 0 : 1);
  }
  function join(on) {
    if (S.mine === on) return;
    S.mine = on;
    aside(on);
    S.filled = S.vis;
  }
  const word = (lane, text, color) => {
    S.words.push({ text, lane, at: now(), color });
    if (S.words.length > 12) S.words.shift();
  };
  /** The kit plugged in, as its settings are kept: 'midi:name', 'pad:name', or ''. */
  const device = () => {
    const c = kitInput.connected;
    return c ? `${c.kind}:${c.name}` : '';
  };
  /** A window, menu or the timing check is up: the kit starts nothing and nothing new is asked. */
  const busy = () => !!document.querySelector('.menu[role="menu"], .modal-backdrop, .hw-syncbox:not([hidden])');

  /** A drum was hit: { piece, vel, at (performance.now ms), from, open, foot, quiet (it already sounded, in the headset) }. */
  function strike({ piece, vel, at, from: by, open, foot = false, quiet = false }) {
    if (!live()) return;
    let v = vel;
    let landed = !S.playing;
    let dead = false;
    const real = by === 'midi' || by === 'pad';
    if (by === 'keys') S.keyAt = performance.now();
    if (real && S.kit !== device()) {
      S.kit = device();
      listen();
    }
    const answered = real && answer({ piece, at, foot });
    if (answered) S.kick = null;
    if (by === 'midi') askSound();
    if (!answered && real && piece === 'kick') {
      const k = kickStart(S.kick, at, stage.engine.playing);
      S.kick = k.last;
      if (k.start) countIn();
    }
    // the pedal on its own never makes the song yours: drummers keep time with that foot
    if (S.playing && S.judge && !watching() && (S.mine || !foot)) {
      const t = S.vis + ((at - (real ? prefs.shift[device()] || 0 : 0) - S.at) / 1000) * S.speed;
      if (!S.mine) {
        S.judge.skip(Math.min(S.vis, t) - 0.02);
        join(true);
      }
      const r = S.judge.hit(piece, t, S.speed, { foot });
      if (r || !foot) S.lastHit = now();
      if (r) {
        if (real && !foot) S.offsets.push(r.ms);
        landed = true;
        dead = Math.abs(r.ms) <= 25;
        if (r.note.open && piece === 'hat') open = true;
        if (Math.abs(r.ms) > 35) word(piece === 'kick' ? -1 : LANES.findIndex((l) => l.piece === r.note.p || l.id === r.note.p), r.ms < 0 ? 'early' : 'late', r.ms < 0 ? '#8fdcff' : '#ffb066');
        piece = r.note.p;
        v = Math.max(v, 0.5);
      }
    }
    if (!quiet && drumSound.sounds(by, kitInput.name)) drumSound.hit(piece, vel, { open });
    if (landed || !foot) road.hit(piece, Math.max(0.45, v), now(), landed, { dead });
  }
  const onHit = (e) => strike(e.detail);
  kitInput.addEventListener('hit', onHit);
  // Space starts the song while it's stopped (it's the kick once it plays), and it's Space again for good with a real
  // kit: one you've hit. Something that's only plugged in (a game controller, a sound card's MIDI socket) takes nothing
  // away: it used to turn the keys off, so the Space meant as a kick stopped the song.
  const onKeys = () => !kitInput.connected || S.kit !== device();
  const listen = () => live() && kitInput.start('highway', { keys: onKeys(), spare: (p) => p === 'kick' && !stage.engine.playing });
  kitInput.addEventListener('change', listen);

  // ------------------------------------------------------------ from the stool --
  function stopCount() {
    const c = S.counting;
    if (!c) return;
    S.counting = null;
    clearTimeout(c.timer);
    for (const k of c.clicks) k && k.stop();
  }
  /** Four clicks in the song's tempo at this spot, then it plays. After the end it starts from the top. */
  async function countIn() {
    const e = stage.engine;
    if (S.counting || e.playing || holding() || busy()) return;
    // a last flourish as the song ends mustn't start it again
    if (S.over && performance.now() - S.over < 1500) return;
    if (asking && asking.kind !== 'pad') closeCard(); // left for later
    const count = (S.counting = { timer: 0, clicks: [], at: 0 });
    if (S.over || (e.duration && e.position >= e.duration - 0.25)) stage.seek(0);
    count.at = e.position || 0;
    const clock = (S.part || S.blank)?.clock;
    const b = clock ? clock.of(count.at) : 0;
    const beat = Math.max(0.25, Math.min(1.5, (clock ? clock.at(b + 1) - clock.at(b) : 0.5) / (e.speed || 1)));
    await Promise.resolve(drumSound.ensure()).catch(() => {});
    if (S.counting !== count) return;
    const t0 = drumSound.ctx ? drumSound.ctx.currentTime + 0.08 : 0;
    for (let i = 0; i < 4; i++) count.clicks.push(drumSound.click(t0 + i * beat, i === 0));
    count.timer = setTimeout(() => {
      S.counting = null;
      if (live() && !e.playing) stage.toggle();
    }, (0.08 + 4 * beat) * 1000);
  }
  function prompt() {
    const kit = kitInput.connected;
    const can = live() && !!kit && !stage.engine.playing && !S.counting && !holding() && !S.failed;
    S.prompt = can ? 'Kick twice to start' : '';
  }

  // ------------------------------------------------------------ its questions --
  let asking = null; // the one question up: { kind: 'sound' | 'pad' | 'time', since, ... }
  let newPad = null; // a pad it doesn't know, hit while the song played
  let wantSound = ''; // a kit still to be asked about its own sound
  function closeCard() {
    if (asking?.kind === 'time') asking.row.remove();
    asking = null;
    card.hidden = true;
    card.innerHTML = '';
  }
  /** A button, with the drum that presses it from the stool. */
  function choice(label, act, piece = null, named = false) {
    const p = piece && pieceOf(piece);
    const b = h('button.btn', { type: 'button', style: p ? { '--c': p.hex } : {} }, p && named ? h('b', { text: `${p.name}: ` }) : null, label);
    if (p) b.classList.add('dp-by');
    b.onclick = () => {
      b.blur();
      closeCard();
      act();
    };
    return b;
  }
  function showCard(q, text, buttons, hint = null) {
    asking = { ...q, since: performance.now() };
    card.innerHTML = '';
    card.setAttribute('aria-label', text);
    card.append(...[h('p', { text }), hint, h(`div.dp-picks.${q.kind}`, null, ...buttons)].filter(Boolean));
    card.hidden = false;
  }
  function ownSound(yes, name = kitInput.name) {
    drumSound.setOwn(name, yes);
    if (name === wantSound) wantSound = '';
  }
  /** Once for each kit: does it make its own sound? Both at once would sound like every hit twice. Never over a song. */
  function askSound() {
    const name = kitInput.name;
    if (name && drumSound.ownOf(name) === undefined && !drumSound.muted) wantSound = name;
    tryAsk();
  }
  function tryAsk() {
    const name = wantSound;
    if (!name || asking || stage.engine.playing || S.counting || busy() || !live()) return;
    if (name !== kitInput.name || drumSound.ownOf(name) !== undefined || drumSound.muted) return;
    showCard({ kind: 'sound', yes: () => ownSound(true, name), no: () => ownSound(false, name) }, 'Do you hear your kit’s own sound?', [
      choice('Yes, use my kit’s sound', () => ownSound(true, name), 'snare', true),
      choice('No, use Stagehand’s drums', () => ownSound(false, name), 'floor', true),
    ]);
  }
  /** A hit while a question is up. True: it was the answer. */
  function answer({ piece, at, foot = false }) {
    const q = asking;
    if (!q || busy()) return false;
    const a = cardAnswer(q.kind, { piece, at, since: q.since, pick: q.pick, foot, playing: stage.engine.playing });
    if (!a) return false;
    const act = q.kind === 'pad' ? q.acts[q.pick] : q[a];
    closeCard();
    act();
    return true;
  }
  const onUnknown = (e) => {
    const { pad, device: dev } = e.detail;
    if (!live() || busy()) return;
    if (asking) {
      // the same new pad again: the next choice
      if (asking.kind !== 'pad' || asking.pad !== `${dev}|${pad}`) return;
      const at = performance.now();
      if (cardAnswer('pad', { at, stepped: asking.stepped, playing: stage.engine.playing }) !== 'step') return;
      asking.stepped = at;
      asking.pick = (asking.pick + 1) % asking.acts.length;
      asking.buttons.forEach((b, i) => b.classList.toggle('on', i === asking.pick));
      return;
    }
    if (stage.engine.playing || S.counting) return void (newPad = e.detail); // asked once the song stops
    askPad(e.detail);
  };
  function askPad({ pad, device: dev }) {
    newPad = null;
    const tie = (piece) => () => kitInput.tie(dev, pad, piece);
    const acts = [...PIECES.map((p) => tie(p.id)), tie('')];
    const buttons = [...PIECES.map((p, i) => choice(p.name, acts[i], p.id)), choice('Ignore this pad', acts[PIECES.length])];
    const hint = h('span.dp-how', { text: 'Hit it again to change. Any other drum says yes.' });
    showCard({ kind: 'pad', pad: `${dev}|${pad}`, acts, buttons, hint, pick: -1, stepped: performance.now() }, 'New pad! What is it?', buttons, hint);
  }
  kitInput.addEventListener('unknown', onUnknown);
  /** Every frame: questions wait out the song. */
  function cards(playing) {
    if (asking?.kind === 'time' && (asking.end.hidden || !asking.row.isConnected)) closeCard();
    if (playing || S.counting) {
      if (asking) closeCard();
    } else if (newPad && !asking && !busy()) askPad(newPad);
    else if (!asking && kitInput.connected) askSound();
  }

  // ------------------------------------------------------------ timing --
  /** What to offer about the kit plugged in: { dev, ms } or null. */
  function advice() {
    const dev = device();
    const ms = timingOff(S.offsets);
    // a full song's worth of hits replaces what was said before, even with "you're fine"
    if (dev && S.offsets.length >= 40) S.advice = ms ? { dev, ms } : null;
    return S.advice && S.advice.dev === dev ? S.advice : null;
  }
  const lands = (a) => `Your hits land about ${Math.abs(a.ms)} ms ${a.ms > 0 ? 'late' : 'early'}.`;
  function shiftBy(dev, ms) {
    const shift = { ...readPrefs().shift };
    if (ms) shift[dev] = ms;
    else delete shift[dev];
    setPref('shift', shift);
    S.advice = null;
    S.offsets = [];
  }
  const apply = (a) => shiftBy(a.dev, lineUp(prefs.shift[a.dev], a.ms));
  /** Offered once on the end card (highway.js builds it just after ended()); it stays in the menu. */
  function offerOnCard() {
    const a = advice();
    const end = root.querySelector('.hw-card');
    if (!a || !end || end.hidden || prefs.offered[a.dev]) return;
    closeCard(); // one question at a time; anything else is asked again later
    const yes = () => apply(a);
    const no = () => {};
    const row = h('div.dp-offer', null, h('span', { text: lands(a) }), choice('Line them up', yes, 'snare', true), choice('Not now', no, 'floor', true));
    end.insertBefore(row, end.querySelector('.hw-card-actions'));
    asking = { kind: 'time', since: performance.now(), row, end, yes, no };
    setPref('offered', { ...readPrefs().offered, [a.dev]: true });
  }

  /** What your level leaves out is still played, by Stagehand's kit, a moment ahead so it's in time. */
  function fillIn() {
    const e = stage.engine;
    if (!S.part || !S.mine || !prefs.aside || watching() || !e.playing || e.mode !== 'stems' || track() < 0 || !e.ctx) return void (S.filled = S.vis);
    const p = e.position;
    const lat = e._latency();
    const to = p + (lat + 0.12) * S.speed;
    if (S.filled < p - 0.1 || S.filled > to + 0.5) S.filled = p + lat * S.speed;
    const all = S.part.all;
    for (let i = after(all, S.filled); i < all.length && all[i].t < to; i++) {
      const n = all[i];
      if (n.lv <= S.part.level && (S.part.limbs === 'all' || (S.part.limbs === 'feet') === (n.p === 'kick'))) continue; // yours
      drumSound.hit(n.p, n.v * 0.75, { open: !!n.open, at: Math.max(e.ctx.currentTime, e.ctx.currentTime - lat + (n.t - p) / S.speed), always: true });
    }
    S.filled = to;
  }

  function log(full) {
    const j = S.judge;
    if (!j || !S.song || watching()) return;
    advice(); // kept for the menu
    S.offsets = [];
    if (j.judged >= 12 && S.secs >= 5 && j.hits > 0) {
      const acc = j.accuracy;
      const all = full && j.judged >= S.part.notes.length * 0.8;
      S.result = { acc, hit: j.hits, notes: j.judged, bestStreak: j.bestStreak, level: prefs.level, limbs: prefs.limbs, hands: feel(j.off.hands), feet: feel(j.off.feet), prev: S.best, songId: S.song.id };
      api.stats.log({ songId: S.song.id, part: 'drums', seconds: S.secs, accuracy: acc, notes: j.judged, hit: j.hits, speed: S.slowest, at: S.since, bestStreak: j.bestStreak, ...(all ? { full: true } : {}) }).catch(() => {});
      if (S.slowest >= 0.999 && j.judged >= 20) S.best = Math.max(S.best || 0, acc);
    }
    j.reset();
    S.secs = 0;
    S.slowest = S.speed;
    S.since = Date.now();
  }

  function begin() {
    S.result = null;
    S.secs = 0;
    S.slowest = 1;
    S.since = Date.now();
    S.mine = false;
    S.over = 0;
    S.kick = null;
    S.vis = stage.engine.position || 0;
    drumSound.ensure && Promise.resolve(drumSound.ensure()).catch(() => {});
    listen();
    paint();
    onShow(true);
    if (!S.part && !S.loading) prepare();
    if (api.app.activity) api.app.activity(`Drums: ${S.song.title}`).catch(() => {});
  }
  function end() {
    stopCount();
    closeCard();
    S.prompt = '';
    log(false);
    join(false);
    kitInput.stop('highway');
    release(false);
    road.clear();
    road.hide();
    paint();
    paintHud();
    onShow(false);
  }

  // ------------------------------------------------------------ its button --
  function paintChip() {
    chip.hidden = !S.on;
    chip.innerHTML = `${icon('drums')}<span>${LEVELS[levelOf(prefs.level)].name}${prefs.limbs === 'hands' ? ' · hands' : prefs.limbs === 'feet' ? ' · kick' : ''}</span>${icon('chevron')}`;
  }
  function openKit() {
    const box = h('div');
    let made = null;
    const m = modal({ title: 'Your drum kit', body: box, wide: true, onClose: () => made && made.destroy() });
    import('./kitsetup.js').then(({ kitSetup }) => box.isConnected && (made = kitSetup(box, { onDone: () => m && m.close && m.close() }))).catch(() => toast({ title: 'Kit set-up couldn’t be opened', kind: 'info' }));
  }
  /** 'chart' or 'read', for this song. What Stagehand hears in it is worked out the first time you pick it. */
  function source(from) {
    if (!S.raw || S.loading || (reads(S.raw) || !(S.raw.chart || S.raw.read) ? 'read' : 'chart') === from) return;
    log(false);
    if (from === 'read' && !S.raw.read) return (S.own = S.song.id), (S.clicked = true), prepare();
    S.own = null;
    S.raw = { ...S.raw, use: from };
    keep(S.song, S.raw);
    take(S.raw);
  }
  /** Two bars round and round, slower at first: where you slipped, or the busiest. */
  function practise() {
    if (!S.part || !S.part.notes.length || !repeat) return;
    const z = toughest(S.part, S.slips);
    log(false);
    repeat.start({ start: Math.max(0, z.start - 0.02), end: z.end - 0.02, label: z.slipped ? 'Where you slipped' : 'The busiest bars' });
    stage.engine.setSpeed(0.6);
    repeat.setTrainer(true);
    stage.seek(Math.max(0, z.start - 0.02));
    if (!stage.engine.playing) stage.toggle();
    toast({ title: z.slipped ? 'The two bars where you slipped most' : 'The two busiest bars', message: 'Round and round, a little faster each time. Stop repeating on the bar at the top.', kind: 'info' });
  }
  chip.onclick = () => {
    const r = chip.getBoundingClientRect();
    const tick = (f) => () => (f() ? '✓' : '');
    const flip = (k, label, about = '') => ({ label, hint: tick(() => !!prefs[k]), keep: true, title: about, onClick: () => setPref(k, !prefs[k]) });
    showMenu(r.left, r.bottom + 6, [
      { heading: true, label: 'How much to play' },
      ...LEVELS.map((l) => ({ label: l.name, title: l.hint, hint: tick(() => prefs.level === l.id), keep: true, onClick: () => setPref('level', l.id) })),
      { label: 'Hands and feet', submenu: LIMBS.map(([id, label]) => ({ label, hint: tick(() => prefs.limbs === id), keep: true, onClick: () => setPref('limbs', id) })) },
      '-',
      { label: 'Practise the hard part', icon: 'repeat', disabled: !(S.part && S.part.notes.length), title: 'Two bars round and round, starting slow', onClick: practise },
      '-',
      {
        label: 'Reading',
        submenu: [
          flip('read', 'Easy reading', 'Fast runs as one block with a number, and a line that says when the groove changes'),
          flip('count', 'Count the beats'),
          flip('names', 'Names of the drums'),
          flip('hands', 'Which hand', 'R and L on the notes'),
        ],
      },
      { ...flip('aside', 'The song’s drums step aside for you', 'They stop when you join in and come back when you stop'), onClick: () => (setPref('aside', !prefs.aside), aside(S.mine)) },
      kitInput.connected?.kind === 'midi'
        ? {
            label: 'Your hits sound from',
            submenu: [
              { label: 'Your kit', hint: tick(() => !!drumSound.muted || drumSound.ownOf(kitInput.name) === true), keep: true, onClick: () => ownSound(true) },
              { label: 'Stagehand', hint: tick(() => !drumSound.muted && drumSound.ownOf(kitInput.name) !== true), keep: true, onClick: () => ownSound(false) },
            ],
          }
        : { label: 'Stagehand’s drum sounds', hint: tick(() => !drumSound.muted), keep: true, title: 'Turn them off if your kit makes its own sound', onClick: () => drumSound.setMuted(!drumSound.muted) },
      ...timingItems(),
      { label: 'Your kit…', icon: 'drums', sub: kitInput.connected ? kitInput.name : 'Computer keys', onClick: openKit },
      '-',
      S.raw && (S.raw.read || S.raw.chart)
        ? {
            label: 'Notes from',
            submenu: [
              { label: 'An online chart', sub: `${S.raw.by ? `By ${S.raw.by}, ` : ''}${S.raw.from}${S.raw.chart ? '' : ' · fits only in places'}`, hint: tick(() => !reads(S.raw)), keep: true, onClick: () => source('chart') },
              { label: 'Stagehand’s own ear', sub: S.raw.read ? 'What it hears in your song' : 'It listens to your song first', hint: tick(() => reads(S.raw)), keep: !!S.raw.read, onClick: () => source('read') },
            ],
          }
        : flip('online', 'Look for a chart online', 'Drum charts made by players (Chorus Encore). Only the song’s name, artist and length are sent. When one fits your song, it’s used; otherwise Stagehand listens to the song and writes its own'),
      { label: 'Get this part again', disabled: S.loading || !S.part, onClick: () => ((S.own = S.raw && S.raw.chart && reads(S.raw) ? S.song.id : null), (S.part = S.judge = null), prepare({ fresh: true })) },
    ]);
  };

  function timingItems() {
    const dev = device();
    const a = advice();
    return [
      ...(a ? [{ label: `${lands(a)} Line them up`, onClick: () => apply(a) }] : []),
      ...(dev && prefs.shift[dev] ? [{ label: 'Put timing back', onClick: () => shiftBy(dev, 0) }] : []),
    ];
  }

  let shown = '';
  function paintHud() {
    const j = S.judge;
    const on = live() && !!j && !watching() && j.judged > 0;
    const tip = live() ? S.prompt : '';
    if (ask.textContent !== tip) ask.textContent = tip;
    ask.hidden = !tip;
    nums.hidden = hands.box.hidden = feet.box.hidden = !on;
    hud.hidden = !on && !tip;
    const key = on ? `${j.hits}|${j.judged}|${j.extra}` : '';
    if (!on || key === shown) return;
    shown = key;
    acc.textContent = `${Math.round(j.accuracy * 100)}%`;
    run.textContent = j.streak;
    for (const [m, list] of [[hands, j.off.hands], [feet, j.off.feet]]) {
      while (m.line.childElementCount < list.length) m.line.append(h('i'));
      while (m.line.childElementCount > list.length) m.line.lastChild.remove();
      list.forEach((ms, i) => {
        const s = m.line.children[i].style;
        s.left = `${50 + Math.max(-50, Math.min(50, ms / 2))}%`;
        s.opacity = String(0.2 + (0.8 * (i + 1)) / list.length);
        s.background = Math.abs(ms) <= 35 ? '#7ff0c0' : ms < 0 ? '#8fdcff' : '#ffb066';
      });
      m.says.textContent = feel(list);
    }
  }
  return {
    chip,
    road,
    /** Drums are on and showing: the neck steps aside and the guitar isn't scored. */
    get active() {
      return live();
    },
    get loading() {
      return holding();
    },
    holds,
    /** Playing on the computer keys: Space is the kick, whatever else it does. */
    get onKeys() {
      return live() && onKeys();
    },
    /** Your hands are on the drum keys right now: a letter beside them was a slip, not a command. */
    get busyKeys() {
      return live() && S.playing && performance.now() - S.keyAt < 700;
    },
    get songId() {
      return S.song ? S.song.id : null;
    },
    get streak() {
      return S.judge && S.mine ? S.judge.streak : 0;
    },
    score() {
      const j = S.judge;
      return live() && j && j.judged && !watching() ? { acc: j.accuracy, streak: j.streak, judged: j.judged } : null;
    },
    /** The part being played, for the headset: notes [[t, piece number, strength, open for, hand]], beats and bars. */
    part() {
      if (!live()) return null;
      const key = [S.song && S.song.id, S.token, S.loading, prefs.level, prefs.limbs, prefs.hands, prefs.read, prefs.count, prefs.names, S.part ? S.part.notes.length : -1, S.failed].join('|');
      if (S.sent && S.sent.key === key) return S.sent;
      const r = (x) => Math.round(x * 1000) / 1000;
      const out = { key, opts: { ...prefs }, writing: !S.part && !S.failed, failed: S.failed || undefined, notes: [], bars: [], rolls: [] };
      if (S.part) {
        const { clock } = S.part;
        out.notes = S.part.notes.map((n) => [r(n.t), PIECES.findIndex((p) => p.id === n.p), r(n.v), r(n.open || 0), n.h || '']);
        out.bars = clock.bars.map((b) => [r(clock.at(b.b)), b.n]);
        out.rolls = S.part.rolls.map((q) => [r(q.t0), r(q.t1), PIECES.findIndex((p) => p.id === q.p), q.n]);
      }
      return (S.sent = out);
    },
    setPref,
    level: () => LEVELS[levelOf(prefs.level)].id,
    strike, // the headset's hits
    /** How the split is going ({ state, progress, … }; null: it isn't). carded: the splitter's own card shows it. Once it's in, the part is read. */
    split(st, carded = false) {
      if (!live() || !S.stemsFirst || S.loading) return;
      if (st && st.state !== 'ready') {
        if (S.failed) (S.failed = ''), (S.hold = !carded && !stage.engine.playing); // (it's being split after all)
        S.coming = carded ? null : st;
        return paint();
      }
      if (st || !S.failed) prepare();
    },
    setSong(song) {
      if (S.song && song && S.song.id === song.id) return;
      release(false);
      if (live()) end();
      S.token++;
      S.song = song || null;
      S.raw = S.part = S.judge = S.result = S.news = S.sent = S.own = null;
      S.loading = S.hold = S.stemsFirst = S.clicked = false;
      S.coming = null;
      S.failed = '';
      S.blank = S.advice = null;
      S.offsets = [];
      S.best = undefined;
      S.slips.clear();
      S.on = !!(song && !song.piece && want().i === 'drums');
      paint();
      if (live()) begin();
    },
    setBest(v) {
      S.best = v;
    },
    setOpen(open) {
      if (S.open === open) return;
      S.open = open;
      if (open && S.on) begin();
      else if (!open && S.on) end();
    },
    turn(on) {
      if (!S.song) return;
      const was = S.on;
      S.on = !!on && !S.song.piece;
      if (S.on && !was && S.open) (S.clicked = true), begin();
      else if (!S.on && was) end();
      paint();
    },
    /** Every frame: t the song clock, vis the picture's clock. */
    frame(t, vis, playing, speed = 1) {
      if (!live()) return;
      if (playing && holding()) {
        stage.engine.pause(); // the song waits for its part, and starts again when it's ready
        S.held = true;
        playing = false;
      }
      const jump = vis < S.vis - 0.05 || vis - S.vis > 0.5;
      const step = Math.max(0, Math.min(0.25, vis - S.vis));
      S.at = performance.now();
      S.speed = speed;
      S.playing = playing;
      S.vis = vis;
      if (jump) from(vis);
      if (playing) (S.over = 0), (S.kick = null);
      // started or moved some other way: the count-in is over
      if (S.counting && (playing || Math.abs((stage.engine.position || 0) - S.counting.at) > 0.5)) stopCount();
      cards(playing);
      prompt();
      paintHud();
      const j = S.judge;
      if (!j || !playing) return;
      if (S.mine && now() - S.lastHit > ALONE) join(false);
      if (covering()) {
        j.skip(vis - j.window * speed);
        const N = S.part.notes;
        for (; S.lit < N.length && N[S.lit].t <= vis; S.lit++) if (vis - N[S.lit].t < 0.2) road.hit(N[S.lit].p, N[S.lit].v, now(), true, { mine: false });
        return void (S.filled = vis);
      }
      S.lit = after(S.part.notes, vis);
      for (const n of j.tick(vis, speed)) S.slips.set(n.bar, (S.slips.get(n.bar) || 0) + 1);
      S.secs += step;
      S.slowest = Math.min(S.slowest, speed);
      fillIn();
    },
    /** Draws the road (highway.js has put the room behind it). */
    draw(t, { pulse = 0, heat = 0 } = {}) {
      const P = S.part || (S.blank && S.blank.of === S.song ? S.blank : (S.blank = Object.assign(setPart(makeSong([], beats() || [], stage.engine.duration || 0), 3), { of: S.song })));
      const auto = covering();
      const R = S.judge ? S.judge.result : null;
      const st = { hit: false, miss: false };
      road.read = !!prefs.read;
      road.draw({
        t,
        now: now(),
        pulse,
        heat,
        clock: P.clock,
        notes: P.notes,
        use: S.part ? (i, s) => P.use.has(`${LANES[i].id}|${s}`) : null,
        fills: P.showFills,
        rolls: P.rolls,
        bars: P.bars,
        count: prefs.count,
        names: prefs.names,
        hands: prefs.hands,
        keys: onKeys() ? KEYS : null,
        words: S.words,
        state: (n) => {
          const r = R ? R[n.k] : 0;
          st.hit = r === 1 || ((r === 2 || auto) && n.t <= t);
          st.miss = r === -1;
          return st;
        },
      });
    },
    ended() {
      if (!live()) return;
      S.over = performance.now();
      const off = S.offsets;
      log(true);
      S.offsets = off;
      queueMicrotask(() => {
        offerOnCard();
        S.offsets = [];
      });
    },
    result: () => S.result,
    /** Pressed on the road itself: touch or mouse. */
    press(x, y) {
      if (!live()) return false;
      const p = road.at(x, y);
      if (p) strike({ piece: p, vel: 0.8, at: performance.now(), from: 'touch', open: false });
      return !!p;
    },
    state: S, // tests
    prefs: () => prefs,
  };
}
const KEYS = Object.fromEntries(PIECES.map((p) => [p.id, p.key]));
