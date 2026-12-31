/**
 * 4.44: the Piano tab. 4.61: a piano home.
 *   What to play   sheet music and your songs (js/pianolibrary.js): the most of the page
 *   Your piano     a slim keyboard that's always there, and grows: every key you press lights up,
 *                  notes rise above it, the chord you hold is named; click keys to play
 * and in a panel that opens over it:
 *   Sound          who makes the sound, which sound, how loud, how hard you have to play
 *   Record         what you play, played back, or saved as a MIDI file
 *   On the highway level, hands and how the falling notes look
 * The same choices stay where they were (Settings, the quick menu's Piano page).
 */
import { state, on } from './store.js';
import { h, icon, toast } from './ui.js';
import { keyboard } from './midi.js';
import { pianoSound, SOUNDS, FUNNY, SOUND_GROUPS, TOUCH } from './pianosound.js';
import { pianoDials } from './pianotone.js';
import { KEYS_LEVELS, bestChord, chordName } from './piano-arrange.js';
import { KEYS_LOOKS, KEYS_COLOURS, KEYS_SIZES, keysPrefs, setKeysPref, KEYS_GLOWS, KEYS_BACKDROPS, KEYS_HANDS } from './keys.js';
import { pianoLibrary } from './pianolibrary.js';
import { setKeyLight, stopListening } from './piecelisten.js';

const root = document.getElementById('page-piano');
const KEY = 'stagehand.pianoPage';
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const nameOf = (m) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;
const isBlack = (m) => [1, 3, 6, 8, 10].includes(m % 12);
/** How many keys show: real keyboard sizes (lowest and highest key), or yours. */
const SIZES = [
  ['25', '25', 48, 72],
  ['37', '37', 48, 84],
  ['49', '49', 36, 84],
  ['61', '61', 36, 96],
  ['76', '76', 28, 103],
  ['88', '88', 21, 108],
];
// play from the computer's keys: the middle letter row is the white keys, the row above the black ones
const QWERTY = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16 };

function load() {
  try {
    return { size: '88', lo: 21, hi: 108, names: 'c', trail: true, qwerty: false, octave: 4, take: null, big: false, ...(JSON.parse(localStorage.getItem(KEY) || '{}') || {}) };
  } catch (_) {
    return { size: '88', lo: 21, hi: 108, names: 'c', trail: true, qwerty: false, octave: 4, take: null, big: false };
  }
}
const P = load();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(P));
  } catch (_) {}
};
const range = () => (P.size === 'mine' ? [P.lo, P.hi] : (SIZES.find((x) => x[0] === P.size) || SIZES[5]).slice(2));

// ---- what's down right now: from the piano, the screen, the computer's keys, a recording playing back
const down = new Map(); // midi → { vel, src }
let pedal = false;
let pedalDepth = 0; // how far down, 0–1 (half-pedalling)
let soft = false;
let mid = false;
let lastVel = 0;
const bars = []; // notes rising above the keys: { m, t0, t1, col }
const rec = { on: false, t0: 0, ev: [] }; // ev: [ms, 1 on / 0 off / 2 sustain (0–127; old takes 0/1) / 4 soft / 5 middle, midi or value, vel]
let learn = 0; // learning your piano's size: 2 = waiting for the lowest key, 1 = the highest
let learnLo = 0;

const colourOf = (m) => {
  const c = KEYS_COLOURS[keysPrefs().colours] || KEYS_COLOURS.neon;
  return m >= 60 ? c.R : c.L;
};

function press(m, vel, src) {
  if (learn) return learnKey(m);
  down.set(m, { vel, src });
  lastVel = vel;
  if (src !== 'piano') pianoSound.noteOn(m, src === 'play' ? vel : pianoSound.touched(vel), true);
  bars.push({ m, t0: performance.now(), t1: 0, col: colourOf(m) });
  if (bars.length > 400) bars.splice(0, bars.length - 400);
  drawSoon();
  if (rec.on && src !== 'play') rec.ev.push([Math.round(performance.now() - rec.t0), 1, m, vel]);
  paintKey(m);
  paintNow();
}
function release(m, src) {
  const d = down.get(m);
  if (!d) return;
  down.delete(m);
  if (src !== 'piano') pianoSound.noteOff(m);
  for (let i = bars.length - 1; i >= 0; i--) if (bars[i].m === m && !bars[i].t1) bars[i].t1 = performance.now();
  if (rec.on && src !== 'play') rec.ev.push([Math.round(performance.now() - rec.t0), 0, m, 0]);
  paintKey(m);
  paintNow();
}
// a piece listened to on its card: the keys show it, left hand and right (piecelisten.js makes the sound)
setKeyLight((m, hand) => {
  const d = down.get(m);
  if (hand != null) {
    if (!d) down.set(m, { vel: 90, src: 'listen' });
  } else if (d && d.src === 'listen') down.delete(m);
  else return;
  paintKey(m);
  paintNow();
});
/** The sustain pedal: true/false or how far down (0–1). */
function setPedal(d, src) {
  const v = typeof d === 'number' ? d : d ? 1 : 0;
  const was = pedalDepth;
  pedalDepth = v;
  pedal = v >= 0.5;
  if (src !== 'piano') pianoSound.setPedal(v);
  // recorded as 0–127 (never 1, which older takes used for "down")
  const val = Math.round(v * 127);
  if (rec.on && src !== 'play' && Math.round(was * 127) !== val) rec.ev.push([Math.round(performance.now() - rec.t0), 2, val === 1 ? 0 : val, 0]);
  paintNow();
}
function setSoft(d, src) {
  soft = !!d;
  if (src !== 'piano') pianoSound.setSoft(soft);
  if (rec.on && src !== 'play') rec.ev.push([Math.round(performance.now() - rec.t0), 4, soft ? 127 : 0, 0]);
  paintNow();
}
function setMid(d, src) {
  mid = !!d;
  if (src !== 'piano') pianoSound.setSostenuto(mid);
  if (rec.on && src !== 'play') rec.ev.push([Math.round(performance.now() - rec.t0), 5, mid ? 127 : 0, 0]);
  paintNow();
}
keyboard.addEventListener('note', (e) => (shown() ? (e.on ? press(e.midi, e.vel, 'piano') : release(e.midi, 'piano')) : null));
keyboard.addEventListener('pedal', (e) => shown() && setPedal(Number.isFinite(e.value) ? e.value : e.down, 'piano'));
keyboard.addEventListener('softpedal', (e) => shown() && setSoft(e.down, 'piano'));
keyboard.addEventListener('midpedal', (e) => shown() && setMid(e.down, 'piano'));
keyboard.addEventListener('change', () => shown() && paintHead());
pianoSound.addEventListener('change', () => shown() && paintSound());

function learnKey(m) {
  if (learn === 2) {
    learnLo = m;
    learn = 1;
    learnMsg.textContent = `Lowest: ${nameOf(m)}. Now press your highest key.`;
    return;
  }
  learn = 0;
  let [lo, hi] = [Math.min(learnLo, m), Math.max(learnLo, m)];
  while (isBlack(lo)) lo--;
  while (isBlack(hi)) hi++;
  if (hi - lo < 11) hi = lo + 12;
  Object.assign(P, { size: 'mine', lo, hi });
  save();
  learnMsg.textContent = '';
  buildKeys();
  paintRange();
  toast({ title: `Your piano: ${nameOf(lo)} to ${nameOf(hi)}`, message: `${hi - lo + 1} keys. Pick it any time under Keys shown.`, kind: 'ok', timeout: 3000 });
}

// ---- the page
const shown = () => state.page === 'piano' && root && root.isConnected;
const status = h('div.pn-status', { role: 'status' });
const devSel = h('select.input', { 'aria-label': 'Your piano' });
const kbWrap = h('div.pn-kbwrap');
const trail = h('canvas.pn-trail', { 'aria-hidden': 'true' });
const kb = h('div.pn-kb', { role: 'group', 'aria-label': 'Piano keys: click to play' });
const nowEl = h('div.pn-now');
const learnMsg = h('span.pn-learn', { role: 'status' });
const rangeSeg = h('div.gseg.pn-seg', { role: 'group', 'aria-label': 'Keys shown' });
const namesSeg = h('div.gseg.pn-seg', { role: 'group', 'aria-label': 'Key names' });
const soundBox = h('div.pn-sound');
const recBox = h('div.pn-rec');
const hwBox = h('div.pn-hw');
const lib = root ? pianoLibrary() : null;

// the panel that opens over the keyboard: one of Sound, Record, On the highway
const PANELS = [
  ['sound', 'Sound', 'volume', soundBox],
  ['rec', 'Record', 'record', recBox],
  ['hw', 'Highway', 'sliders', hwBox],
];
const panelTitle = h('h2');
const panelBody = h('div.pn-panelbody');
const panel = h('section.pn-panel', { id: 'pn-panel', hidden: true }, h('header', null, panelTitle, h('span.grow'), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', title: 'Close', html: icon('x'), onclick: () => openPanel(null) })), panelBody);
let panelOpen = null;
const panelBtns = PANELS.map(([id, label, ic]) => h('button.chip', { type: 'button', html: `${icon(ic)}<span>${label}</span>`, 'aria-expanded': 'false', 'aria-controls': 'pn-panel', dataset: { panel: id }, onclick: () => openPanel(panelOpen === id ? null : id) }));
function openPanel(id) {
  const was = panelOpen;
  panelOpen = id;
  panel.hidden = !id;
  if (id) fitPanel();
  for (const b of panelBtns) b.setAttribute('aria-expanded', String(b.dataset.panel === id));
  const at = PANELS.find((x) => x[0] === id);
  if (at) {
    panelTitle.textContent = at[0] === 'hw' ? 'On the highway' : at[1];
    panel.dataset.panel = id;
    panelBody.scrollTop = 0;
  } else if (was && panel.contains(document.activeElement)) panelBtns.find((b) => b.dataset.panel === was).focus();
  for (const [x, , , box] of PANELS) box.hidden = x !== id;
}
// the panel never reaches past the top of the page
const fitPanel = () => (panel.style.maxHeight = `${Math.max(200, Math.min(560, dock.getBoundingClientRect().top - root.getBoundingClientRect().top - 16))}px`);
window.addEventListener('resize', () => panelOpen && shown() && fitPanel());
const bigBtn = h('button.chip.pn-bigbtn', { type: 'button', onclick: () => setBig(!P.big) });
const dock = h('div.pn-dock');
function setBig(v) {
  P.big = !!v;
  save();
  dock.classList.toggle('big', P.big);
  bigBtn.innerHTML = `${icon('chevron')}<span>${P.big ? 'Smaller keys' : 'Bigger keys'}</span>`;
  bigBtn.setAttribute('aria-expanded', String(P.big));
  drawSoon();
}
if (root) {
  kbWrap.append(trail, kb);
  panelBody.append(soundBox, recBox, hwBox);
  dock.append(
    panel,
    h('div.pn-bar', null, status, devSel, nowEl, learnMsg, h('span.grow'), ...panelBtns, bigBtn),
    kbWrap,
    h('div.pn-bar.pn-opts', null, h('label.pn-lab', { text: 'Keys shown' }), rangeSeg, h('span.pn-gap'), h('label.pn-lab', { text: 'Names' }), namesSeg, h('span.grow'), trailBtn(), qwertyBtn(), panicBtn())
  );
  root.append(lib.el, dock);
  dock.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panelOpen) {
      e.stopPropagation();
      openPanel(null);
    }
    if (e.code === 'Space' && e.target.tagName === 'BUTTON') e.stopPropagation();
  });
  openPanel(null);
  setBig(P.big);
}

function paintHead() {
  const has = !!keyboard.input;
  status.className = `pn-status ${has ? 'ok' : 'off'}`;
  const say = has ? `${keyboard.name} is connected` : keyboard.error || 'Looking for your piano…';
  status.title = say;
  status.replaceChildren(h('i'), h('span.pn-say', { text: say }));
  devSel.hidden = !has;
  keyboard.devices().then((list) => {
    devSel.replaceChildren(...(list.length ? list.map((d) => h('option', { value: d.id, text: d.label, selected: d.id === keyboard.deviceId || (keyboard.input && keyboard.input.id === d.id) ? true : null })) : [h('option', { value: '', text: 'No piano plugged in' })]));
  });
}
devSel.onchange = () => keyboard.setDevice(devSel.value, devSel.selectedOptions[0] ? devSel.selectedOptions[0].textContent : '');

// ---- the keys
let keyEls = new Map();
function buildKeys() {
  const [lo, hi] = range();
  kb.replaceChildren();
  keyEls = new Map();
  const whites = [];
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  const w = 100 / whites.length;
  kb.style.setProperty('--ww', `${w}%`);
  let wi = 0;
  for (let m = lo; m <= hi; m++) {
    const black = isBlack(m);
    const el = h(`div.pn-key.${black ? 'black' : 'white'}`, { 'data-m': String(m), title: nameOf(m) });
    if (black) el.style.left = `${wi * w - w * 0.31}%`;
    else {
      el.style.left = `${wi * w}%`;
      wi++;
    }
    el.style.width = `${black ? w * 0.62 : w}%`;
    el.append(h('span.pn-name', { text: nameOf(m) }));
    if (m === 60) el.classList.add('mid');
    if (m % 12 === 0) el.classList.add('c');
    kb.append(el);
    keyEls.set(m, el);
  }
  kb.dataset.names = P.names;
  for (const m of down.keys()) paintKey(m);
}
function paintKey(m) {
  const el = keyEls.get(m);
  if (!el) return;
  const d = down.get(m);
  el.classList.toggle('on', !!d);
  if (d) {
    el.style.setProperty('--c', colourOf(m));
    el.style.setProperty('--v', String(0.45 + (d.vel / 127) * 0.55));
  }
}
// the screen's keys: press, slide along to glide, let go
let mouseDown = false;
kb.addEventListener('pointerdown', (e) => {
  const k = e.target.closest('.pn-key');
  if (!k) return;
  mouseDown = true;
  kb.setPointerCapture(e.pointerId);
  pianoSound.ready().then(() => press(Number(k.dataset.m), 96, 'screen'));
});
kb.addEventListener('pointermove', (e) => {
  if (!mouseDown) return;
  const k = document.elementFromPoint(e.clientX, e.clientY);
  const key = k && k.closest && k.closest('.pn-key');
  const m = key ? Number(key.dataset.m) : null;
  for (const [x, d] of down) if (d.src === 'screen' && x !== m) release(x, 'screen');
  if (m != null && !down.has(m)) press(m, 96, 'screen');
});
const upAll = () => {
  mouseDown = false;
  for (const [x, d] of [...down]) if (d.src === 'screen') release(x, 'screen');
};
kb.addEventListener('pointerup', upAll);
kb.addEventListener('pointercancel', upAll);

// what you're holding: its notes, the chord they make, the pedal, how hard you played
function paintNow() {
  const held = [...down.keys()].sort((a, b) => a - b);
  const w = new Array(12).fill(0);
  for (const m of held) w[m % 12] += 1;
  const c = held.length >= 2 ? bestChord(w, held[0] % 12) : null;
  nowEl.replaceChildren(
    h('b.pn-chord', { text: c ? chordName(c) : held.length === 1 ? nameOf(held[0]) : held.length ? '—' : '' }),
    h('span.pn-held', { text: held.length > 1 ? held.map(nameOf).join(' ') : held.length ? '' : 'Play something' }),
    h('span.pn-pedals', null,
      h(`span.pn-pedal.pn-soft${soft ? '.on' : ''}`, { text: 'Soft', title: 'The soft pedal (left)' }),
      h(`span.pn-pedal.pn-mid${mid ? '.on' : ''}`, { text: 'Middle', title: 'The middle pedal: holds only the notes already down' }),
      h(`span.pn-pedal${pedal ? '.on' : pedalDepth > 0.08 ? '.half' : ''}`, { text: 'Pedal', title: 'The sustain pedal (lights part way when it’s half down)', style: `--depth:${Math.round(pedalDepth * 100)}%` })
    ),
    h('span.pn-vel', { title: 'How hard you played the last note' }, h('i', { style: `width:${Math.round((lastVel / 127) * 100)}%` }))
  );
}

// notes rise above the keys while you play (like the piano videos, the other way up)
let raf = 0;
function drawSoon() {
  if (P.big && shown() && !raf) raf = requestAnimationFrame(drawTrail);
}
function drawTrail() {
  raf = 0;
  if (!shown() || !P.big) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = kbWrap.clientWidth;
  const H = trail.clientHeight;
  if (trail.width !== Math.round(W * dpr) || trail.height !== Math.round(H * dpr)) {
    trail.width = Math.round(W * dpr);
    trail.height = Math.round(H * dpr);
  }
  const ctx = trail.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (P.trail) {
    const now = performance.now();
    const speed = 0.09; // px per ms
    for (let i = bars.length - 1; i >= 0; i--) {
      const b = bars[i];
      const el = keyEls.get(b.m);
      const top = H - (now - b.t0) * speed;
      const bottom = b.t1 ? H - (now - b.t1) * speed : H;
      if (bottom < 0) {
        bars.splice(i, 1);
        continue;
      }
      if (!el) continue;
      const x = el.offsetLeft + 1;
      const w = el.offsetWidth - 2;
      ctx.fillStyle = b.col;
      ctx.shadowColor = b.col;
      ctx.shadowBlur = 12;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.roundRect(x, Math.max(0, top), w, Math.max(3, bottom - Math.max(0, top)), Math.min(5, w / 2));
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
  // stops once there's nothing left to rise: an empty picture isn't drawn over and over while you search
  if (P.trail && bars.length) raf = requestAnimationFrame(drawTrail);
}

function seg(el, items, get, set) {
  el.replaceChildren(
    ...items.map(([v, text, tip]) => {
      const b = h('button', { type: 'button', text, title: tip || '', 'aria-pressed': String(get() === v) });
      b.onclick = () => {
        set(v);
        for (const x of el.children) x.setAttribute('aria-pressed', String(x === b));
      };
      return b;
    })
  );
}
function paintRange() {
  const items = SIZES.map(([id, n, lo, hi]) => [id, n, `${n} keys: ${nameOf(lo)} to ${nameOf(hi)}`]);
  if (P.lo !== 21 || P.hi !== 108 || P.size === 'mine') items.push(['mine', 'Mine', `Your piano: ${nameOf(P.lo)} to ${nameOf(P.hi)}`]);
  seg(rangeSeg, items, () => P.size, (v) => {
    P.size = v;
    save();
    buildKeys();
  });
  const fit = h('button', { type: 'button', text: 'Find mine', title: 'Press your lowest key, then your highest: shows just your keys' });
  fit.onclick = async () => {
    await keyboard.start('pianopage');
    if (!keyboard.input) return toast({ title: 'No piano found', message: 'Plug it in by USB and turn it on.', kind: 'err' });
    learn = 2;
    learnMsg.textContent = 'Press your lowest key…';
  };
  rangeSeg.append(fit);
  seg(namesSeg, [['c', 'C only', 'The name on every C'], ['all', 'All', 'The name on every key'], ['none', 'Off']], () => P.names, (v) => {
    P.names = v;
    kb.dataset.names = v;
    save();
  });
}
function toggle(label, ic, key, tip, after) {
  const b = h('button.chip', { type: 'button', html: `${icon(ic)}<span>${label}</span>`, title: tip, 'aria-pressed': String(!!P[key]) });
  b.onclick = () => {
    P[key] = !P[key];
    save();
    b.setAttribute('aria-pressed', String(P[key]));
    if (after) after();
  };
  return b;
}
function trailBtn() {
  return toggle('Rising notes', 'wave', 'trail', 'Notes rise above the keys as you play', drawSoon);
}
function qwertyBtn() {
  return toggle('Computer keys', 'music', 'qwerty', 'Play with the computer’s keys: A S D F G H J K are the white keys, W E T Y U the black ones, Z and X change octave', () => toast({ title: P.qwerty ? 'Play with A to K' : 'Computer keys off', message: P.qwerty ? 'W E T Y U are the black keys; Z and X go down and up an octave.' : '', kind: 'info', timeout: 2500 }));
}
function panicBtn() {
  const b = h('button.btn.small.ghost', { type: 'button', html: `${icon('x')}<span>All notes off</span>`, title: 'Stops any note that’s stuck' });
  b.onclick = () => {
    for (const m of [...down.keys()]) release(m, 'screen');
    pianoSound.allOff();
    stopPlayback();
  };
  return b;
}
// the computer's keys, while this page is open and you're not typing
const qHeld = new Map();
window.addEventListener(
  'keydown',
  (e) => {
    if (!shown() || !P.qwerty || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'x') {
      P.octave = Math.max(1, Math.min(7, P.octave + (k === 'z' ? -1 : 1)));
      save();
      toast({ title: `Octave ${P.octave}`, kind: 'info', timeout: 900 });
    } else if (k in QWERTY) {
      const m = 12 * (P.octave + 1) + QWERTY[k];
      qHeld.set(k, m);
      pianoSound.ready().then(() => press(m, 96, 'screen'));
    } else return;
    e.preventDefault();
    e.stopPropagation();
  },
  true
);
window.addEventListener(
  'keyup',
  (e) => {
    const m = qHeld.get(e.key.toLowerCase());
    if (m == null) return;
    qHeld.delete(e.key.toLowerCase());
    release(m, 'screen');
  },
  true
);

// ---- sound
function paintSound() {
  const fromSel = h('div.gseg.pn-seg', { role: 'group', 'aria-label': 'Who makes the sound' });
  seg(fromSel, [[false, 'The piano itself'], [true, 'Stagehand']], () => pianoSound.on, async (v) => {
    const ok = await pianoSound.setOn(v);
    if (v) toast(ok ? { title: 'Stagehand plays your piano', message: 'Turn the piano’s own volume down so you hear only this.' } : { title: 'No piano yet', message: keyboard.error || 'Plug it in by USB and turn it on. The sound starts when it’s found.', kind: 'err' });
  });
  const cards = h('div.pn-voicelist');
  for (const [g, glabel] of SOUND_GROUPS) {
    const row = h('div.pn-voices');
    cards.append(h('h3.pn-group', { text: glabel }), row);
    for (const [id, label] of SOUNDS.filter((x) => x[2] === g)) {
      const b = h('button.pn-voice', { type: 'button', 'aria-pressed': String(pianoSound.voice === id), text: FUNNY.has(id) ? `${label} 🤪` : label });
      b.onclick = async () => {
        pianoSound.setVoice(id);
        for (const x of cards.querySelectorAll('.pn-voice')) x.setAttribute('aria-pressed', String(x === b));
        await pianoSound.ready();
        pianoSound.noteOn(60, 90, true);
        setTimeout(() => pianoSound.noteOff(60), 350);
      };
      row.append(b);
    }
  }
  const dials = pianoDials({ big: true }); // volume, low notes, high notes: the same dials as over the piano part
  const touch = h('div.gseg.pn-seg', { role: 'group', 'aria-label': 'Touch' });
  seg(touch, Object.entries(TOUCH).map(([id, [name, tip]]) => [id, name, tip]), () => pianoSound.touch, (v) => pianoSound.setTouch(v));
  const hear = h('button.btn.small.soft', { type: 'button', html: `${icon('play')}<span>Hear it</span>` });
  hear.onclick = () => pianoSound.demo();
  soundBox.replaceChildren(
    h('div.pn-row', null, h('label.pn-lab', { text: 'Sound from' }), fromSel),
    h('p.pn-hint', { text: pianoSound.on ? 'Turn the piano’s own volume down, or plug headphones into the PC.' : 'Keys you click here, and recordings, still play in Stagehand’s sound.' }),
    cards,
    h('div.pn-row', null, h('label.pn-lab', { text: 'Tone' }), dials.el, hear),
    h('div.pn-row', null, h('label.pn-lab', { text: 'Touch' }), touch)
  );
}

// ---- record: what you play, kept until you record again
let playing = [];
const fmt = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
function paintRec() {
  const take = P.take;
  const recBtn = h(`button.btn.pn-recbtn${rec.on ? '.on' : ''}`, { type: 'button', html: `<i></i><span>${rec.on ? 'Stop' : 'Record'}</span>` });
  recBtn.onclick = () => {
    if (rec.on) {
      rec.on = false;
      for (const m of down.keys()) rec.ev.push([Math.round(performance.now() - rec.t0), 0, m, 0]);
      P.take = rec.ev.length ? { ev: rec.ev, at: Date.now() } : P.take;
      save();
      if (rec.ev.length) toast({ title: 'Recorded', message: `${rec.ev.filter((x) => x[1] === 1).length} notes.`, kind: 'ok', timeout: 2000 });
    } else {
      stopPlayback();
      rec.on = true;
      rec.t0 = performance.now();
      rec.ev = [];
    }
    paintRec();
  };
  const playBtn = h('button.btn.small.soft', { type: 'button', html: `${icon(playing.length ? 'pause' : 'play')}<span>${playing.length ? 'Stop' : 'Play it back'}</span>`, disabled: !take || rec.on ? true : null });
  playBtn.onclick = () => (playing.length ? stopPlayback() : playBack());
  const midiBtn = h('button.btn.small.soft', { type: 'button', html: `${icon('download')}<span>Save as MIDI</span>`, title: 'A .mid file: open it in any music program', disabled: !take || rec.on ? true : null });
  midiBtn.onclick = () => saveMidi(take);
  const n = take ? take.ev.filter((x) => x[1] === 1).length : 0;
  panelBtns[1].classList.toggle('pn-live', rec.on);
  recBox.replaceChildren(
    h('div.pn-row', null, recBtn, h('span.pn-hint', { text: rec.on ? 'Recording: play away. The pedals are kept too.' : take ? `Last take: ${n} notes, ${fmt(take.ev[take.ev.length - 1][0])}` : 'Press Record and play. Nothing is kept until you do.' })),
    h('div.pn-row', null, playBtn, midiBtn)
  );
}
function playBack() {
  const take = P.take;
  if (!take) return;
  pianoSound.ready().then(() => {
    for (const [t, k, m, v] of take.ev) {
      playing.push(
        setTimeout(() => {
          if (k === 1) press(m, v, 'play');
          else if (k === 0) release(m, 'play');
          else if (k === 4) setSoft(m >= 64, 'play');
          else if (k === 5) setMid(m >= 64, 'play');
          else setPedal(m === 1 ? 1 : m / 127, 'play');
        }, t)
      );
    }
    playing.push(setTimeout(stopPlayback, take.ev[take.ev.length - 1][0] + 50));
    paintRec();
  });
}
function stopPlayback() {
  for (const id of playing) clearTimeout(id);
  playing = [];
  for (const [m, d] of [...down]) if (d.src === 'play') release(m, 'play');
  if (pedalDepth) setPedal(false, 'play');
  if (soft) setSoft(false, 'play');
  if (mid) setMid(false, 'play');
  if (shown()) paintRec();
}
/** A standard MIDI file (one track, 120 beats a minute, 480 ticks a beat: a tick is 1/960 s). */
export function midiFile(ev) {
  const out = [];
  const vlq = (n) => {
    const b = [n & 0x7f];
    while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80);
    return b;
  };
  let last = 0;
  const trk = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20]; // tempo: 500000 µs a beat
  for (const [t, k, m, v] of ev) {
    const tick = Math.round(t * 0.96);
    trk.push(...vlq(Math.max(0, tick - last)));
    last = Math.max(last, tick);
    if (k === 1) trk.push(0x90, m & 0x7f, Math.max(1, v & 0x7f));
    else if (k === 0) trk.push(0x80, m & 0x7f, 0);
    else if (k === 4) trk.push(0xb0, 67, m >= 64 ? 127 : 0);
    else if (k === 5) trk.push(0xb0, 66, m >= 64 ? 127 : 0);
    else trk.push(0xb0, 64, m === 1 ? 127 : Math.max(0, Math.min(127, m)));
  }
  trk.push(0, 0xff, 0x2f, 0);
  const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  out.push(...[0x4d, 0x54, 0x68, 0x64], ...u32(6), 0, 0, 0, 1, 0x01, 0xe0);
  out.push(...[0x4d, 0x54, 0x72, 0x6b], ...u32(trk.length), ...trk);
  return new Uint8Array(out);
}
function saveMidi(take) {
  if (!take) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([midiFile(take.ev)], { type: 'audio/midi' }));
  const d = new Date(take.at || Date.now());
  a.download = `Stagehand piano ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}.mid`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---- how the piano looks on the highway (the same as the quick menu's Piano page there)
function paintHw() {
  const p = keysPrefs();
  const sel = (label, key, items) => {
    const s = h('select.input', { 'aria-label': label });
    for (const [v, text] of items) s.append(h('option', { value: v, text, selected: String(p[key]) === String(v) ? true : null }));
    s.onchange = () => (setKeysPref(key, s.value), key === 'level' && paintHw());
    return h('div.pn-row', null, h('label.pn-lab', { text: label }), s);
  };
  const names = h('input', { type: 'checkbox', checked: p.names !== false ? true : null });
  names.onchange = () => setKeysPref('names', names.checked);
  hwBox.replaceChildren(
    sel('Level', 'level', Object.entries(KEYS_LEVELS).map(([id, l]) => [id, l.name])),
    h('p.pn-level-say', { text: (KEYS_LEVELS[p.level] || KEYS_LEVELS.medium).hint }),
    sel('Hands', 'hands', KEYS_HANDS),
    sel('Show', 'look', KEYS_LOOKS),
    sel('Colours', 'colours', Object.entries(KEYS_COLOURS).map(([id, c]) => [id, c.name])),
    sel('Glow', 'glow', KEYS_GLOWS.map(([id, l]) => [id, l])),
    sel('Behind the notes', 'backdrop', KEYS_BACKDROPS),
    sel('Piano size', 'size', KEYS_SIZES.map(([id, l]) => [id, l])),
    h('label.pn-row.pn-check', null, names, h('span', { text: 'Note names on the falling notes' }))
  );
}

function render() {
  if (!shown()) return;
  paintHead();
  buildKeys();
  paintRange();
  paintNow();
  paintSound();
  paintRec();
  paintHw();
  lib.show();
  drawSoon();
}
on('page', () => {
  if (state.page !== 'piano') stopListening();
  if (state.page === 'piano') {
    keyboard.start('pianopage').then(() => shown() && paintHead());
    render();
  } else {
    if (rec.on) {
      rec.on = false;
      if (rec.ev.length) P.take = { ev: rec.ev, at: Date.now() };
      save();
    }
    panelBtns[1].classList.remove('pn-live');
    openPanel(null);
    stopPlayback();
    upAll();
    learn = 0;
    down.clear();
    bars.length = 0;
    pedal = false;
    pedalDepth = 0;
    soft = false;
    mid = false;
    keyboard.stop('pianopage');
  }
});
on('library', () => shown() && lib.songsChanged());
