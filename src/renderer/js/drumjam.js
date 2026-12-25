/**
 * Freestyle on the Drums page: a click or a groove to play along to, how steady
 * you are, and your own beats: record layer on layer over a loop, tidy them,
 * draw on the timeline, keep them. Everything is timed on the audio clock, and
 * a beat is stored in beats, so its tempo can change.
 */
import { h, icon, toast } from './ui.js';
import { kitInput } from './kitinput.js';
import { drumSound } from './drumsound.js';
import { PIECES, pieceOf } from './kitpieces.js';
import { PATTERNS } from './groove.js';
import { createLoopRoad } from './looproad.js';

const KEY = 'stagehand.beats';
const AHEAD = 0.12; // seconds of the loop set up in advance
const VIEW_KEY = 'stagehand.jamview';
const VIEWS = [
  ['road', 'Road'],
  ['grid', 'Grid'],
  ['both', 'Both'],
];

/* ------------------------------------------------ the rules (plain, testable) -- */

export const wrap = (b, len) => ((b % len) + len) % len;

/** To the nearest step of a grid: 4 to the beat (sixteenths) or 3 (triplets). `len` wraps the end to the start. */
export function snap(beat, div, len = 0) {
  const s = Math.round(beat * div) / div;
  return len ? wrap(s, len) : s;
}

/** Sixteenths, unless triplets fit clearly better. */
export function gridFor(hits) {
  if (hits.length < 3) return 4;
  const off = (div) => hits.reduce((sum, x) => sum + Math.abs(x.b - snap(x.b, div)), 0);
  return off(3) < off(4) * 0.5 ? 3 : 4;
}

/** The hits as they sound: inside the loop, tidied or as played; one of each drum in one place (the hardest). */
export function shownHits(hits, len, tidy) {
  const div = gridFor(hits);
  const out = new Map();
  for (const x of hits) {
    if (x.b >= len) continue;
    const b = tidy ? snap(x.b, div, len) : x.b;
    const k = `${x.p}|${b.toFixed(3)}`;
    if (!out.has(k) || out.get(k).v < x.v) out.set(k, { ...x, b, raw: x });
  }
  return [...out.values()].sort((a, b) => a.b - b.b);
}

/** A loop being made: its hits, and how it looked before each layer (for undo). */
export const newLoop = (hits = [], bars = 1) => ({ hits, bars, history: [], layer: null });

/** A hit on a layer. The first one of a new layer remembers how things were. */
export function addHit(loop, hit, layer) {
  const history = layer === loop.layer ? loop.history : [...loop.history, { hits: loop.hits, bars: loop.bars }].slice(-60);
  return { ...loop, hits: [...loop.hits, hit], history, layer };
}

/** Changes the hits (or bars) in one undoable step. */
export function change(loop, next) {
  return { ...loop, ...next, history: [...loop.history, { hits: loop.hits, bars: loop.bars }].slice(-60), layer: null };
}

export function undo(loop) {
  const last = loop.history[loop.history.length - 1];
  return last ? { ...loop, ...last, history: loop.history.slice(0, -1), layer: null } : loop;
}

/** Every time a hit of a looping beat falls in [from, to), in beats since the loop began. */
export function eventsBetween(hits, len, from, to) {
  const out = [];
  for (let pass = Math.max(0, Math.floor(from / len)); pass * len < to; pass++) {
    for (const x of hits) {
      const beat = pass * len + x.b;
      if (beat >= from && beat < to) out.push({ hit: x, beat });
    }
  }
  return out.sort((a, b) => a.beat - b.beat);
}

/** How far a hit is from its place, in ms (early is less than 0). */
export function offBy(beat, div, bpm) {
  return (beat - snap(beat, div)) * (60000 / bpm);
}

/** One friendly word for how early or late. */
export function timingWord(ms) {
  const a = Math.abs(ms);
  if (a <= 25) return 'Right on it';
  if (a <= 55) return ms < 0 ? 'A touch early' : 'A touch late';
  return ms < 0 ? 'Early' : 'Late';
}

export function nextName(beats) {
  const n = Math.max(0, ...beats.map((b) => Number(/^Beat (\d+)$/.exec(b.name)?.[1] || 0)));
  return `Beat ${n + 1}`;
}

/* ------------------------------------------------------------- kept beats -- */

function loadBeats() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((b) => b && Array.isArray(b.hits)) : [];
  } catch (_) {
    return [];
  }
}
function saveBeats(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch (_) {
    return false;
  }
}

/* --------------------------------------------------------------- the screen -- */

export function drumJam(box) {
  let drums = null; // the app's groove player (drums.js), once loaded
  let alive = true;
  let loop = newLoop();
  let tidy = false;
  let click = false;
  let groove = '';
  let mode = null; // the loop: null, 'count' (counting in), 'rec', 'play' or 'once'
  let running = false; // the clock
  let t0 = 0; // audio time of beat 0
  let bpm = 100;
  let start = 0; // the beat the loop began
  let upTo = 0; // beats already set up to sound
  let clickUpTo = 0;
  let session = 0;
  let timer = 0;
  let frame = 0;
  let planned = []; // sounds set for later: { at, stop }
  let playing = null; // the kept beat that was asked for
  let offs = [];
  let wordTimer = 0;
  const cursor = {}; // where the arrow keys are on each lane, in grid steps

  const len = () => loop.bars * 4;
  const spb = () => 60 / bpm;
  const beatAt = (t) => (t - t0) / spb();
  const timeOf = (beat) => t0 + beat * spb();
  const heard = () => beatAt(drumSound.ctx.currentTime - drumSound.latency);
  const looping = () => mode && mode !== 'count';

  /* ---- the clock ---- */

  async function ready() {
    if (!drums) {
      const mod = await import('./drums.js');
      if (!alive) return false;
      drums = mod.drums;
      drums.addEventListener('change', onDrums);
      bpm = drums.bpm;
    }
    await drumSound.ensure();
    if (drumSound.ctx.state !== 'running') await drumSound.ctx.resume().catch(() => {});
    return alive;
  }

  /** Starts (or restarts) the clock at beat 0, with the groove if one is picked. */
  async function restart() {
    silence();
    running = false;
    if (!(await ready())) return false;
    bpm = drums.bpm;
    if (groove) {
      drums.setPattern(groove);
      await drums.start(true);
      t0 = drums.startTime;
    } else t0 = drumSound.ctx.currentTime + 0.1;
    if (!alive) return false;
    running = true;
    for (const x of loop.hits) delete x.skip; // the clock starts again from 0
    upTo = -1e9;
    clickUpTo = 0;
    clearInterval(timer);
    timer = setInterval(tick, 25);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
    return true;
  }

  function halt() {
    if (click || groove || mode) return;
    running = false;
    clearInterval(timer);
    cancelAnimationFrame(frame);
    silence();
    for (const d of beatDots) d.classList.remove('on');
    head.hidden = true;
  }

  /** Takes back what was set up to sound but hasn't yet. */
  function silence() {
    for (const p of planned) p.stop();
    planned = [];
  }
  function plan(piece, vel, open, at) {
    const p = drumSound.hit(piece, vel, { open, at, always: true });
    if (p) planned.push(p);
  }

  function tick() {
    if (!running || !drumSound.ctx) return;
    const now = drumSound.ctx.currentTime;
    const to = beatAt(now + AHEAD);
    planned = planned.filter((p) => p.at > now);
    // the click, and always the count-in
    for (let b = Math.max(clickUpTo, Math.ceil(beatAt(now) - 0.05)); b < to; b++) {
      const counting = mode === 'count' && b >= start - 4 && b < start;
      if (click || counting) plan(b % 4 === 0 ? 'accent' : 'click', 1, false, timeOf(b));
      clickUpTo = b + 1;
    }
    if (mode) {
      const from = Math.max(upTo, beatAt(now) - 0.05) - start;
      let until = to - start;
      if (mode === 'once') until = Math.min(until, len());
      for (const { hit, beat } of eventsBetween(shownHits(loop.hits, len(), tidy), len(), from, until)) {
        const at = start + beat;
        // a hit you just played has been heard already: don't sound it twice
        if (hit.raw.skip != null && Math.abs(at - hit.raw.skip) < 0.02) continue;
        plan(hit.p, hit.v, hit.o, timeOf(at));
      }
      upTo = start + until;
    }
  }

  function draw() {
    if (!running) return;
    frame = requestAnimationFrame(draw);
    const b = heard();
    const n = b < 0 ? -1 : Math.floor(b) % 4;
    const lit = b >= 0 && b % 1 < 0.35;
    beatDots.forEach((d, i) => d.classList.toggle('on', lit && i === n));
    if (mode === 'count') {
      const left = Math.ceil(start - b);
      count.hidden = false;
      count.textContent = String(Math.max(1, Math.min(4, left)));
      if (b >= start - 0.05) {
        mode = 'rec';
        count.hidden = true;
        paint();
      }
    }
    if (mode === 'once' && b - start >= len()) return stopLoop();
    head.hidden = !looping();
    if (looping()) head.style.left = `${(wrap(b - start, len()) / len()) * 100}%`;
  }

  function onDrums() {
    if (!running) {
      bpm = drums.bpm;
      return paint();
    }
    if (groove && !drums.on) groove = ''; // stopped from somewhere else
    if (drums.bpm !== bpm) {
      const now = drumSound.ctx.currentTime;
      const at = beatAt(now);
      silence();
      bpm = drums.bpm;
      t0 = groove ? drums.startTime : now - at * spb();
      upTo = at;
      clickUpTo = Math.ceil(at);
    }
    halt();
    paint();
  }

  /* ---- your hits ---- */

  function onHit(e) {
    const { piece, vel, at, from, open } = e.detail;
    road.hit(piece, vel);
    // a kit you hear for itself isn't sounded again (your recorded beat still is)
    if (drumSound.sounds(from, kitInput.name)) drumSound.hit(piece, vel, { open, always: from === 'keys' });
    if (!running || !drumSound.ctx) return;
    // where you meant it: on the clock you were hearing when you hit
    const t = drumSound.ctx.currentTime - (performance.now() - at) / 1000 - drumSound.latency;
    const beat = beatAt(t);
    if ((click || groove) && beat > -0.5) steady(piece, offBy(beat, PATTERNS.find((p) => p.id === groove)?.swing ? 3 : 4, bpm));
    const rel = beat - start;
    if ((mode === 'rec' || mode === 'count') && rel > -0.35) {
      const b = wrap(rel, len());
      const x = { p: piece, b: Math.round(b * 1000) / 1000, v: Math.round(vel * 100) / 100, o: open ? 1 : 0 };
      const place = start + rel; // and where it will sound next time round, if that's about now
      x.skip = tidy ? place - b + snap(b, gridFor([...loop.hits, x])) : place;
      loop = addHit(loop, x, `${session}:${Math.floor((rel + 0.35) / len())}`);
      playing = null;
      paintLanes();
      paintButtons();
    }
  }

  function steady(piece, ms) {
    const dot = h('i', { style: `--c:${pieceOf(piece).hex};left:${50 + Math.max(-48, Math.min(48, ms * 0.4))}%` });
    dots.append(dot);
    while (dots.children.length > 12) dots.firstChild.remove();
    offs = [...offs, ms].slice(-4);
    word.textContent = timingWord(offs.reduce((a, b) => a + b, 0) / offs.length);
    word.classList.toggle('dj-good', Math.abs(ms) <= 25);
    clearTimeout(wordTimer);
    wordTimer = setTimeout(() => (offs = []), 2000);
  }

  /* ---- what you can do ---- */

  async function record() {
    if (mode === 'rec') {
      mode = 'play';
      return paint();
    }
    if (mode === 'count') return stopLoop();
    session += 1;
    playing = null;
    if (mode === 'once') mode = 'play';
    if (mode === 'play') {
      mode = 'rec'; // on top of the loop that's going round
      return paint();
    }
    // from the top: four clicks (over the groove, if one is picked), then the loop
    if (!(await restart())) return;
    start = 4;
    mode = 'count';
    upTo = start;
    paint();
  }

  async function playLoop(how = 'play') {
    mode = null;
    if (!(await restart())) return;
    start = 0;
    mode = how;
    upTo = start;
    paint();
  }

  function stopLoop() {
    mode = null;
    playing = null;
    count.hidden = true;
    head.hidden = true;
    silence();
    clickUpTo = 0;
    halt();
    paint();
  }

  async function toggleClick() {
    click = !click;
    silence();
    clickUpTo = 0;
    if (click && !running) await restart();
    else halt();
    upTo = running ? beatAt(drumSound.ctx.currentTime) : 0;
    paint();
  }

  async function pickGroove(id) {
    groove = id;
    if (!(await ready())) return;
    if (!id) {
      drums.stop();
      halt();
    } else if (running && drums.on) drums.setPattern(id);
    else {
      const was = mode;
      mode = null;
      if (!(await restart())) return;
      if (was) {
        start = was === 'rec' || was === 'count' ? 4 : 0;
        mode = start ? 'count' : was;
        upTo = start;
      }
    }
    paint();
  }

  async function tempo(by) {
    if (!(await ready())) return;
    if (by === 'tap') drums.tap();
    else drums.setBpm(drums.bpm + by);
  }

  function setBars(n) {
    loop = { ...loop, bars: n };
    upTo = running ? beatAt(drumSound.ctx.currentTime) : 0;
    silence();
    paint();
  }

  function keep() {
    const hits = loop.hits.filter((x) => x.b < len()).map((x) => [x.p, x.b, x.v, x.o]);
    if (!hits.length) return;
    const list = loadBeats();
    const beat = { id: `b${Date.now().toString(36)}`, name: nextName(list), bars: loop.bars, bpm: Math.round(bpm), tidy, hits };
    if (!saveBeats([beat, ...list])) return toast({ title: 'Couldn’t keep that beat', message: 'There’s no room left to save it.', kind: 'err' });
    toast({ title: `Kept as ${beat.name}`, message: 'You can rename it on the shelf.', timeout: 2500 });
    paintShelf();
  }

  /** A kept beat onto the timeline (Undo brings back what was there). */
  async function load(beat, how) {
    if (mode) stopLoop();
    loop = change(loop, { bars: beat.bars, hits: beat.hits.map(([p, b, v, o]) => ({ p, b, v, o })) });
    tidy = !!beat.tidy;
    if (!(await ready())) return;
    drums.setBpm(beat.bpm);
    paint();
    if (how) {
      playing = { id: beat.id, how };
      await playLoop(how);
    }
  }

  function remove(beat) {
    const list = loadBeats();
    const at = list.findIndex((b) => b.id === beat.id);
    if (at < 0) return;
    if (playing?.id === beat.id) stopLoop();
    saveBeats(list.filter((b) => b.id !== beat.id));
    paintShelf();
    toast({
      title: `${beat.name} deleted`,
      kind: 'info',
      timeout: 7000,
      actions: [
        {
          label: 'Undo',
          onClick: () => {
            const now = loadBeats();
            now.splice(at, 0, beat);
            saveBeats(now);
            if (alive) paintShelf();
          },
        },
      ],
    });
  }

  function rename(beat, name) {
    const list = loadBeats();
    const b = list.find((x) => x.id === beat.id);
    if (b) b.name = name.trim().slice(0, 40) || b.name;
    saveBeats(list);
    paintShelf();
  }

  /** Adds or takes away a hit at a grid step, from the mouse or the keys. */
  function toggleAt(piece, b) {
    const near = shownHits(loop.hits, len(), tidy).find((x) => x.p === piece && Math.abs(x.b - b) < 0.13);
    playing = null;
    if (near) loop = change(loop, { hits: loop.hits.filter((x) => !(x.p === piece && Math.abs((tidy ? snap(x.b, gridFor(loop.hits), len()) : x.b) - near.b) < 0.001)) });
    else {
      loop = change(loop, { hits: [...loop.hits, { p: piece, b, v: 0.8, o: 0 }] });
      drumSound.hit(piece, 0.8, { always: true });
    }
    paintLanes();
    paintButtons();
  }

  /* ---- the strip ---- */

  const button = (cls, html, onclick, attrs = {}) => h(`button.btn.${cls}`, { type: 'button', html, onclick, ...attrs });
  const label = (ic, text) => `${icon(ic)}<span>${text}</span>`;
  const beatDots = [0, 1, 2, 3].map(() => h('i'));
  const clickBtn = button('dj-click', '', toggleClick, { 'aria-pressed': 'false' });
  clickBtn.append(h('span', { text: 'Click' }), h('span.dj-beats', { 'aria-hidden': 'true' }, ...beatDots));
  const bpmShow = h('output.dj-bpm');
  const tempoBox = h(
    'div.dj-group',
    null,
    button('dj-small', '−', () => tempo(-2), { 'aria-label': 'Slower' }),
    bpmShow,
    button('dj-small', '+', () => tempo(2), { 'aria-label': 'Faster' }),
    button('dj-tap', 'Tap', () => tempo('tap'), { title: 'Tap the tempo you want' }),
  );
  const grooveSel = h(
    'select.dj-select',
    {
      'aria-label': 'Groove to play along to',
      onchange: () => {
        pickGroove(grooveSel.value);
        grooveSel.blur(); // so your keys are drums again
      },
    },
    h('option', { value: '', text: 'No groove' }),
    ...PATTERNS.filter((p) => p.id !== 'click').map((p) => h('option', { value: p.id, text: p.name })),
  );
  const midiKit = () => (kitInput.connected?.kind === 'midi' ? kitInput.name : '');
  const ownNow = (kit) => drumSound.muted || drumSound.ownOf(kit) === true;
  const flipSound = () => (midiKit() ? drumSound.setOwn(midiKit(), !ownNow(midiKit())) : drumSound.setMuted(!drumSound.muted));
  const soundBtn = button('dj-sound', '', flipSound, { title: 'Turn off if your kit makes its own sound' });
  const volume = h('input.dj-vol', { type: 'range', min: '0', max: '1', step: '0.05', 'aria-label': 'Kit volume', oninput: () => drumSound.setVolume(volume.value) });
  const dots = h('div.dj-dots', { 'aria-hidden': 'true' });
  const word = h('strong.dj-word', { role: 'status' });
  const meter = h('div.dj-steady', null, h('span.dj-side', { text: 'Early' }), dots, h('span.dj-side', { text: 'Late' }), word);

  /* ---- the recorder ---- */

  const recBtn = button('dj-rec', '', record);
  const playBtn = button('dj-play', '', () => (mode ? stopLoop() : playLoop()));
  const bars = h('div.dj-bars', { role: 'radiogroup', 'aria-label': 'Loop length' }, ...[1, 2, 4].map((n) => h('button', { type: 'button', role: 'radio', text: n === 1 ? '1 bar' : `${n} bars`, onclick: () => setBars(n) })));
  const tidyBtn = button('dj-tidy', label('wand', 'Tidy the timing'), () => ((tidy = !tidy), silence(), (upTo = running ? beatAt(drumSound.ctx.currentTime) : 0), paint()));
  const undoBtn = button('dj-undo', label('restore', 'Undo last layer'), () => ((loop = undo(loop)), silence(), paint()));
  const clearBtn = button('dj-clear', label('trash', 'Clear'), () => ((loop = change(loop, { hits: [] })), silence(), paint()));
  const keepBtn = button('dj-keep', label('heart', 'Keep'), keep);

  const head = h('div.dj-head', { hidden: true });
  const count = h('div.dj-count', { hidden: true, 'aria-live': 'assertive' });
  const hint = h('p.dj-hint', { text: 'Press Record and play, or click the lines to draw a beat.' });
  const lanes = PIECES.map((p) => {
    const lane = h('div.dj-lane', { tabindex: '0', role: 'group', dataset: { piece: p.id }, style: `--c:${p.hex}` });
    lane.addEventListener('click', (e) => {
      const r = lane.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * len();
      // the hit under the mouse, else the nearest sixteenth
      const hitB = e.target.dataset.b;
      toggleAt(p.id, hitB != null ? Number(hitB) : snap(x, loop.hits.length ? gridFor(loop.hits) : 4, len()));
    });
    lane.addEventListener('keydown', (e) => {
      const steps = len() * 4;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') cursor[p.id] = wrap((cursor[p.id] || 0) + (e.key === 'ArrowRight' ? 1 : -1), steps);
      else if (e.key === 'Enter') toggleAt(p.id, wrap(cursor[p.id] || 0, steps) / 4);
      else return;
      e.preventDefault();
      e.stopPropagation();
      paintLanes();
    });
    return lane;
  });
  const names = h('div.dj-names', { 'aria-hidden': 'true' }, ...PIECES.map((p) => h('span', { text: p.name, style: `--c:${p.hex}` })));
  const grid = h('div.dj-grid', null, ...lanes, head);
  const timeline = h('div.dj-timeline', null, names, grid, count);
  const shelf = h('div.dj-shelf');
  const roadCanvas = h('canvas.dj-road', { role: 'img', 'aria-label': 'The loop as a drum highway' });
  const views = h('div.dj-bars.dj-view', { role: 'radiogroup', 'aria-label': 'What to show' }, ...VIEWS.map(([id, text]) => h('button', { type: 'button', role: 'radio', text, dataset: { view: id }, onclick: () => setView(id) })));

  const root = h(
    'div.dj-root',
    null,
    h('div.dj-strip', null, clickBtn, tempoBox, grooveSel, h('div.dj-group.dj-out', null, soundBtn, volume)),
    h('div.dj-strip', null, meter, h('span.dj-grow'), views),
    h('div.dj-strip', null, recBtn, playBtn, bars, h('span.dj-grow'), tidyBtn, undoBtn, clearBtn, keepBtn),
    roadCanvas,
    timeline,
    hint,
    shelf,
  );
  box.append(root);

  /* ---- the road ---- */

  const at = { moving: false, rel: 0, spb: 0.6, count: 0, once: false };
  const road = createLoopRoad(roadCanvas, {
    clock() {
      at.moving = !!mode && running;
      at.rel = at.moving ? heard() - start : 0;
      at.spb = spb();
      at.count = mode === 'count' ? Math.max(1, Math.min(4, Math.ceil(-at.rel))) : 0;
      at.once = mode === 'once';
      return at;
    },
  });

  function setView(id) {
    root.dataset.view = id;
    [...views.children].forEach((b) => b.setAttribute('aria-checked', String(b.dataset.view === id)));
    try {
      localStorage.setItem(VIEW_KEY, id);
    } catch (_) {
      // it just won't be remembered
    }
    road.poke();
  }

  /* ---- painting ---- */

  function paintLanes() {
    const n = len();
    const shown = shownHits(loop.hits, n, tidy);
    grid.style.setProperty('--beats', n);
    for (const lane of lanes) {
      const p = lane.dataset.piece;
      const mine = shown.filter((x) => x.p === p);
      lane.setAttribute('aria-label', `${pieceOf(p).name}: ${mine.length} ${mine.length === 1 ? 'hit' : 'hits'}. Arrows to move, Enter to add or remove.`);
      const marks = mine.map((x) => h(`i.dj-hit${x.o ? '.dj-open' : ''}`, { dataset: { b: x.b }, style: `left:${(x.b / n) * 100}%;--v:${x.v}` }));
      lane.replaceChildren(...marks, h('b.dj-cursor', { style: `left:${(wrap(cursor[p] || 0, n * 4) / (n * 4)) * 100}%` }));
    }
    hint.hidden = loop.hits.length > 0;
    road.set(shown, n);
  }

  function paintButtons() {
    const rec = mode === 'rec' || mode === 'count';
    recBtn.innerHTML = `<i></i><span>${mode === 'count' ? 'Get ready' : rec ? 'Recording' : loop.hits.length ? 'Add a layer' : 'Record'}</span>`;
    recBtn.classList.toggle('dj-on', rec);
    recBtn.setAttribute('aria-pressed', String(rec));
    playBtn.innerHTML = label(mode ? 'stop' : 'play', mode ? 'Stop' : 'Play');
    playBtn.disabled = !mode && !loop.hits.length;
    [...bars.children].forEach((b, i) => {
      b.setAttribute('aria-checked', String([1, 2, 4][i] === loop.bars));
      b.disabled = rec;
    });
    tidyBtn.setAttribute('aria-pressed', String(tidy));
    undoBtn.disabled = !loop.history.length;
    clearBtn.disabled = !loop.hits.length;
    keepBtn.disabled = !loop.hits.length;
    for (const card of shelf.querySelectorAll('.dj-card'))
      for (const b of card.querySelectorAll('[data-how]')) b.setAttribute('aria-pressed', String(playing?.id === card.dataset.id && playing.how === b.dataset.how && !!mode));
  }

  function paint() {
    clickBtn.setAttribute('aria-pressed', String(click));
    bpmShow.replaceChildren(h('b', { text: String(Math.round(bpm)) }), h('small', { text: 'BPM' }));
    grooveSel.value = groove;
    meter.classList.toggle('dj-idle', !click && !groove);
    if (!click && !groove) {
      dots.replaceChildren();
      word.textContent = 'Turn on the click to see your timing';
      word.classList.remove('dj-good');
    } else if (word.textContent.startsWith('Turn')) word.textContent = 'Play along';
    const kit = midiKit();
    const quiet = kit ? ownNow(kit) : drumSound.muted;
    soundBtn.innerHTML = label(quiet ? 'volumeOff' : 'volume', kit ? `Your hits sound from: ${quiet ? 'your kit' : 'Stagehand'}` : `Kit sounds from Stagehand: ${quiet ? 'off' : 'on'}`);
    soundBtn.setAttribute('aria-pressed', String(!quiet));
    volume.value = String(drumSound.volume);
    paintLanes();
    paintButtons();
    road.poke();
  }

  function paintShelf() {
    const list = loadBeats();
    const card = (beat) => {
      const marks = beat.hits.map(([p, b, v]) => {
        const row = PIECES.findIndex((x) => x.id === p);
        return row < 0 ? '' : `<circle cx="${(b / (beat.bars * 4)) * 156 + 2}" cy="${row * 5 + 3}" r="${1 + v * 1.4}" fill="${PIECES[row].hex}"/>`;
      });
      const name = h('input.dj-name', { value: beat.name, maxlength: '40', 'aria-label': 'Name of this beat', onchange: () => rename(beat, name.value), onkeydown: (e) => e.key === 'Enter' && name.blur() });
      const how = (id, ic, text) =>
        button('dj-small', label(ic, text), () => (playing?.id === beat.id && playing.how === id && mode ? stopLoop() : load(beat, id)), { dataset: { how: id }, 'aria-pressed': 'false' });
      return h(
        'div.dj-card',
        { dataset: { id: beat.id } },
        name,
        h('span.dj-mini', { html: `<svg viewBox="0 0 160 41" preserveAspectRatio="none" aria-hidden="true">${marks.join('')}</svg>` }),
        h('small', { text: `${beat.bars} ${beat.bars === 1 ? 'bar' : 'bars'} · ${beat.bpm} BPM` }),
        h(
          'div.dj-card-acts',
          null,
          how('once', 'play', 'Play'),
          how('play', 'loop', 'Loop'),
          button('dj-small', label('edit', 'Open'), () => load(beat), { title: 'Put it on the timeline' }),
          button('dj-small.dj-del', icon('trash'), () => remove(beat), { 'aria-label': `Delete ${beat.name}`, title: 'Delete' }),
        ),
      );
    };
    shelf.replaceChildren(...(list.length ? [h('h3', { text: 'Your beats' }), h('div.dj-cards', null, ...list.map(card))] : []));
    paintButtons();
  }

  const onSound = () => paint();
  kitInput.addEventListener('hit', onHit);
  kitInput.addEventListener('change', onSound);
  drumSound.addEventListener('change', onSound);
  kitInput.start('jam', { keys: true });
  let view = 'both';
  try {
    view = localStorage.getItem(VIEW_KEY) || view;
  } catch (_) {
    // the usual view
  }
  setView(VIEWS.some(([id]) => id === view) ? view : 'both');
  paint();
  paintShelf();
  // make the kit's sounds and find the tempo now, so the first hit is instant
  ready()
    .then((ok) => ok && paint())
    .catch(() => {});

  return {
    destroy() {
      alive = false;
      running = false;
      mode = null;
      clearInterval(timer);
      cancelAnimationFrame(frame);
      clearTimeout(wordTimer);
      silence();
      road.destroy();
      if (drums) {
        drums.removeEventListener('change', onDrums);
        if (groove) drums.stop();
      }
      kitInput.removeEventListener('hit', onHit);
      kitInput.removeEventListener('change', onSound);
      drumSound.removeEventListener('change', onSound);
      kitInput.stop('jam');
      root.remove();
    },
  };
}
