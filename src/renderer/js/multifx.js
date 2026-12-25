/**
 * 4.36: Multi-FX, the Stagehand MX-50: an on-screen multi-effects unit for people who don't want to
 * build a signal chain (Jam and Tones).
 *
 *   FACTORY presets: the Famous tones in banks of five, by style (guitar, or bass when a bass is plugged in).
 *   USER presets: 50 of your own (10 banks of five), kept in the app's data folder (multifx.json).
 *   A footswitch plays a preset at once. PRESET mode: the five switches pick sounds. STOMP mode: they
 *   switch the sound's first five effects on and off. The knobs turn the amp (Gain, Bass, Mid, Treble,
 *   Master); EDIT (or the eight effect buttons, or the arrows) opens one effect's own first five controls.
 *   STORE keeps what you hear in one of your 50 presets, or puts it on one of the tone keys.
 *   TAP sets the sound's delay time. Factory presets never change.
 *
 * Nothing here keeps its own idea of what plays: the sound is the rig's live tone (it carries a small
 * "mfx" note: which preset it came from and whether it was edited), so keys, the tone menu and the
 * other page's copy of this unit all agree. The screen is drawn from that after the rig says it changed.
 *
 * ALL the places on the picture are in the one table MX below (the picture is art/multifx.avif):
 * a new picture only needs that table measured again.
 */
import { h, icon, toneToast, toast, modal } from './ui.js';
import { api } from './api.js';
import { rig } from './rig.js';
import { on, emit } from './store.js';
import { NAME_MAX, nameProblem, suggestName } from './tonename.js';
import { tonelib, nowPlayingTone, orderedGear, knobsOf, saveTone, saveNewTone, assignSlot, useTone, bySlot, activeSlot, slotKeyWords, SLOT_COUNT } from './tonelib.js';
import { gearInfo, gearName } from './gearspec.js';
import { knobDrag } from './knobdrag.js';
import { fmtKnob } from './rigui.js';
import { FAMOUS, famousTone } from './famous-tones.js';
import { LOOP_KEY } from './loopswitch.js';

const KEY = 'stagehand.multifx';
const POS = 'stagehand.multifx.pos';
const USED = 'stagehand.multifx.used';

// ------------------------------------------------- where things are --
// positions on the picture, in its own pixels (2000 × 1000). Measured from the picture; measure again for a new one.
export const MX = {
  W: 2000,
  H: 1000,
  lcd: { x: 460, y: 149, w: 1054, h: 156 }, // the blue screen
  sw: { x: [335, 668, 1000, 1330, 1663], y: 820, size: 128, ledY: 723, ledR: 11 }, // footswitches 1–5 and the light above each
  bank: { x: 186, up: 288, down: 566, size: 128 }, // BANK ▲ and BANK ▼ footswitches
  knob: { x: [530, 768, 1003, 1240, 1475], y: 585, size: 136, ring: 80 }, // the five knobs (names and values show on the screen above them)
  matrix: { x: [503.5, 645, 787, 929.5, 1071, 1213, 1353.5, 1495], y: 377, w: 72, h: 60, ledY: 432.5, ledR: 11 }, // the eight effect buttons and their lights
  btn: { w: 122, h: 78, edit: [1681, 166], store: [1838, 166], tap: [1682, 276], mode: [1840, 276], left: [1684, 395], right: [1840, 395] },
};
export const BLOCKS = ['COMP', 'WAH', 'DRIVE', 'AMP', 'CAB', 'MOD', 'DELAY', 'REVERB']; // the picture's labels, left to right
const BLOCK_WORDS = ['Compressor', 'Wah / filter', 'Drive', 'Amp', 'Cabinet', 'Modulation', 'Delay', 'Reverb'];
const { W, H, lcd: LCD } = MX;

// the screen's colours (the picture's blue is very strong: the screen is dimmed a little behind the text)
const TEXT = '#eafcff';
const BOX = '#dff6ff';
const INK = '#0b2a8a';

// ------------------------------------------------------- pure helpers --
const pad2 = (n) => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const USER_SLOTS = 50;
export const PER_BANK = 5;

const STYLE_ORDER = ['Metal', 'Punk', 'Grunge', 'Blues', 'Funk', 'Country', 'Surf', 'Reggae', 'Jazz', 'Ambient', 'Indie', 'Clean', 'Classic rock', 'Rock', 'Lead', 'Voices and spin'];
// the talk box and the spinning speaker tones share one bank
const styleOf = (e) => ((e.tags || []).some((t) => t === 'talk box' || t === 'rotary') ? 'Voices and spin' : STYLE_ORDER.find((s) => (e.tags || []).includes(s)) || 'Rock');

/** The factory presets for guitar or bass, in order (grouped by style). Empty places are left at the end for more. */
export function factoryList(kind) {
  const list = FAMOUS.filter((e) => e.kind === kind)
    .map((e, i) => ({ e, i, r: STYLE_ORDER.indexOf(styleOf(e)) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.e);
  const total = Math.max(kind === 'bass' ? 0 : 50, Math.ceil(list.length / PER_BANK) * PER_BANK);
  while (list.length < total) list.push(null);
  return list;
}

/** Every bank in the order ▲ steps through: the factory banks, then your ten. { set: 'F'|'U', n, name, first } */
export function banksFor(kind) {
  const f = factoryList(kind);
  const out = [];
  for (let b = 0; b * PER_BANK < f.length; b++) {
    const chunk = f.slice(b * PER_BANK, b * PER_BANK + PER_BANK).filter(Boolean);
    out.push({ set: 'F', n: b + 1, name: chunk.length ? styleOf(chunk[0]).toUpperCase() : 'MORE SOON', first: b * PER_BANK + 1 });
  }
  for (let b = 0; b < USER_SLOTS / PER_BANK; b++) out.push({ set: 'U', n: b + 1, name: 'YOURS', first: b * PER_BANK + 1 });
  return out;
}

/** Which of the eight effect buttons a piece of gear belongs to (-1: none, e.g. the Loop switcher). */
export function blockOf(g) {
  if (!g || g.key === LOOP_KEY) return -1;
  if (g.slot === 'amp') return 3;
  if (g.slot === 'cab') return 4;
  if (g.key === 'Pedal_Mouthpiece') return 1; // the talk box sits with the wah: a mouth-shaped filter
  if (g.key === 'Pedal_Carousel') return 5; // the spinning speaker is a modulation
  const info = gearInfo(g.key) || {};
  if (info.sec === 'echoes') return 6;
  if (info.sec === 'rooms') return 7;
  const c = String(info.c || '');
  if (c === 'Dynamics') return 0;
  if (c === 'Filter' || c === 'Pitch') return 1;
  if (c === 'Modulation' || c === 'Tremolo' || c === 'The Lab') return 5;
  if (c === 'Delay') return 6;
  if (c === 'Reverb') return 7;
  return 2;
}

/** A piece as a short word for the screen. */
export function gearAbbr(g) {
  const b = blockOf(g);
  const key = String(g.key || '');
  if (b === 3) return 'AMP';
  if (b === 4) return 'CAB';
  if (b === 0) return /Gate/i.test(key) ? 'GATE' : 'COMP';
  if (b === 6) return 'DLY';
  if (b === 7) return 'REV';
  if (/Mouthpiece/i.test(key)) return 'TALK';
  if (/Carousel/i.test(key)) return 'ROTR';
  if (/Wah/i.test(key)) return 'WAH';
  if (/Octav|Pitch/i.test(key)) return 'OCT';
  if (/Chorus/i.test(key)) return 'CHR';
  if (/Flang/i.test(key)) return 'FLG';
  if (/Phas/i.test(key)) return 'PHS';
  if (/Trem|Vibe/i.test(key)) return 'TRM';
  if (/Fuzz|Buzz/i.test(key)) return 'FUZZ';
  if (/EQ/i.test(key)) return 'EQ';
  if (b === 2) return 'DRV';
  if (b === 1) return 'FLT';
  return 'MOD';
}

/** The effects the five switches turn on and off in STOMP: the first five that aren't the amp, cabinet or Loop switcher. */
export function stompPieces(tone) {
  return orderedGear(tone).filter((g) => g.slot !== 'amp' && g.slot !== 'cab' && g.key !== LOOP_KEY).slice(0, 5);
}

/** The pieces behind one effect button. */
export function piecesOf(tone, block) {
  return orderedGear(tone).filter((g) => blockOf(g) === block);
}

const AMP_FIVE = [
  ['Gain', /^(gain|preamp|loudness 1|volume 1|vol 1)$/i],
  ['Bass', /^bass$/i],
  ['Mid', /^(mid|midrange|mids)$/i],
  ['Treble', /^(treble|high)$/i],
  ['Master', /^(master|volume|loudness|loudness 2|presence)$/i],
];
/** The amp's Gain, Bass, Mid, Treble and Master as the five knobs: [knob | null]. */
export function ampFive(amp) {
  const ks = amp ? knobsOf(amp).filter((k) => !k.side) : [];
  return AMP_FIVE.map(([, re]) => ks.find((k) => re.test(k.name)) || null);
}

/** A piece's first five controls. */
export function pieceFive(g) {
  const ks = g ? knobsOf(g).filter((k) => !k.side) : [];
  return [0, 1, 2, 3, 4].map((i) => ks[i] || null);
}

/** A knob's value for the screen: amps run 1–100, shown as 0–10 like the dials on a real amp. */
export function knobText(k, v) {
  if (k.max === 100 && k.min <= 1 && !k.unit && !k.labels) return (Math.round((v / 10) * 10) / 10).toFixed(1);
  if (!k.unit && !k.labels && /time/i.test(k.name) && k.max >= 100) return `${Math.round(v)} ms`; // delay times are milliseconds
  return fmtKnob(k, v);
}

const share = (k, v) => {
  if (k.log && k.min > 0) return Math.log(v / k.min) / Math.log(k.max / k.min);
  return (v - k.min) / (k.max - k.min || 1);
};

// a short list of sensible gear to add for each effect button (guitar, bass)
const ADD = {
  0: [['Pedal_Compression', 'Rack_StudioCompressor'], ['Bass_Pedal_MBComp', 'Pedal_Compression']],
  1: [['Pedal_USWah', 'Pedal_ModernWah', 'Pedal_AutoFilter', 'Pedal_EQ5'], ['Bass_Pedal_BassWah', 'Bass_Pedal_BassAutoFilter', 'Bass_Pedal_BassEQ8']],
  2: [['Pedal_LineDrive', 'Pedal_SuperDrive', 'Pedal_Distortion', 'Pedal_MetalDistortion', 'Pedal_FuzzWasHe'], ['Bass_Pedal_BassOverdrive', 'Bass_Pedal_BassDistortion', 'Bass_Pedal_BassFuzz']],
  5: [['Pedal_Chorus', 'Pedal_ClassicFlanger', 'Pedal_Phaser', 'Pedal_Tremolo'], ['Bass_Pedal_BassChorus', 'Bass_Pedal_BassFlanger', 'Bass_Pedal_BassPhase']],
  6: [['Pedal_AnalogueDelay', 'Rack_TapeEcho', 'Pedal_ModDelay'], ['Bass_Pedal_BassFilterDelay', 'Bass_Pedal_BassFilterEcho']],
  7: [['Pedal_SpringReverb', 'Pedal_DigitalVerb', 'Rack_StudioPlate'], ['Rack_StudioPlate', 'Pedal_DigitalVerb']],
};
/** What can be added for an effect button (only gear the app knows). Amp and cabinet are never added. */
export function addChoices(block, kind) {
  const l = ADD[block];
  if (!l) return [];
  return l[kind === 'bass' ? 1 : 0].filter((k) => gearInfo(k));
}
const slotForNew = (key) => {
  const info = gearInfo(key) || {};
  if (info.t === 'rack') return 'rack';
  return /Modulation|Tremolo|Delay|Reverb/.test(info.c || '') ? 'post' : 'pre';
};

// ------------------------------------------------------ shared state --
// your 50 presets (shared by every copy of the unit on screen), and the sound waiting to reach the rig
let USER = {};
let userLoaded = false;
let pend = null; // an edited tone that the rig hasn't been given yet
let pendTimer = 0;
let pendT = 0;
let taps = [];

function loadUser() {
  if (userLoaded) return;
  userLoaded = true;
  Promise.resolve(api.multifx.get())
    .then((d) => {
      USER = (d && d.user) || {};
      emit('multifx');
    })
    .catch(() => {});
}

// has the player picked a preset on the unit before? (until then the screen says how to start)
let used = null;
const usedBefore = () => {
  if (used === null) {
    try {
      used = localStorage.getItem(USED) === '1';
    } catch (_) {
      used = false;
    }
  }
  return used;
};
const markUsed = () => {
  if (usedBefore()) return;
  used = true;
  try {
    localStorage.setItem(USED, '1');
  } catch (_) {}
};

const kindNow = () => (rig.instrument === 'bass' ? 'bass' : 'guitar');
const isMine = () => rig.mode === 'live' && !!rig.liveTone && !!rig.liveTone.mfx;
/** The tone the unit shows and edits: the edit not yet sent, our own live tone, or whatever is playing. */
function curTone() {
  if (pend) return pend;
  if (isMine()) return rig.liveTone;
  const np = nowPlayingTone();
  return np && np.tone && np.tone.gear && np.tone.gear.length ? np.tone : null;
}
const curName = () => (pend ? pend.name : isMine() ? rig.liveTone.name : nowPlayingTone().name);
const curMfx = () => (pend ? pend.mfx : isMine() ? rig.liveTone.mfx : null);

function sendNow() {
  clearTimeout(pendTimer);
  pendTimer = 0;
  const t = pend;
  pend = null;
  if (!t) return;
  pendT = performance.now();
  rig.setLiveTone(t);
}
function sendSoon() {
  const since = performance.now() - pendT;
  clearTimeout(pendTimer);
  if (since > 140) sendNow();
  else pendTimer = setTimeout(sendNow, 140 - since);
}

const cloneTone = (t) => ({ ...t, gear: orderedGear(t).map((g) => ({ ...g, knobs: { ...(g.knobs || {}) } })) });

/** Makes a change to the sound (a copy of what plays), marks it EDITED and sends it to the rig soon. */
function edit(fn) {
  const base = curTone();
  if (!base || (!isMine() && !pend && rig.autoSong)) return false;
  const t = cloneTone(base);
  const m = curMfx();
  fn(t);
  t.mfx = { ...(m || { src: '', after: '' }), edited: true };
  t.fromLabel = 'MX-50 (changed, not stored)';
  t.gel = '#98cfee';
  pend = t;
  sendSoon();
  return true;
}

// ------------------------------------------------------------ the board --
const pct = (n, of) => `${((n / of) * 100).toFixed(3)}%`;
const place = (cx, cy, w, hh = w) => ({ left: pct(cx - w / 2, W), top: pct(cy - hh / 2, H), width: pct(w, W), height: pct(hh, H) });
const svgNS = 'http://www.w3.org/2000/svg';
const se = (tag, attrs = {}) => {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};
const polar = (cx, cy, r, deg) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];
const arc = (cx, cy, r, a0, a1) => {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

export function multifx() {
  loadUser();
  const el = h('div.mx', { role: 'group', 'aria-label': 'Stagehand MX-50 multi-effects' });
  const svg = se('svg', { class: 'mx-svg', viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' });
  const defs = se('defs');
  defs.innerHTML = `<radialGradient id="mxled"><stop offset="0" stop-color="#fff3e8"/><stop offset=".22" stop-color="#ff7a5c"/><stop offset=".6" stop-color="#ff2a1c"/><stop offset="1" stop-color="#b3120f"/></radialGradient>
<radialGradient id="mxglow"><stop offset="0" stop-color="#ff3a22" stop-opacity=".85"/><stop offset=".45" stop-color="#ff2a1c" stop-opacity=".3"/><stop offset="1" stop-color="#ff2a1c" stop-opacity="0"/></radialGradient>`;
  svg.append(defs);
  const lcd = h('canvas.mx-lcd', { 'aria-hidden': 'true' });
  Object.assign(lcd.style, { left: pct(LCD.x, W), top: pct(LCD.y, H), width: pct(LCD.w, W), height: pct(LCD.h, H) });
  const say = h('div.mx-sr', { 'aria-live': 'polite', 'aria-atomic': 'true' });

  // where we are: set 'F' or 'U', bank number, mode, which effect is open, what the screen is showing
  let pos = { set: 'F', bank: 1 };
  try {
    const p = JSON.parse(localStorage.getItem(POS) || 'null');
    if (p && (p.set === 'F' || p.set === 'U') && p.bank >= 1) pos = { set: p.set, bank: p.bank };
  } catch (_) {}
  let mode = 'preset'; // 'preset' | 'stomp'
  let sel = null; // an effect button 0–7 while its controls are open
  let sub = 0; // which piece, when an effect holds more than one
  let screen = null; // { kind: 'bank' | 'note' | 'store' | 'add', … }
  let screenTimer = 0;
  let lastSrc = '';
  let lastKind = '';
  let raf = 0;
  let knobs = [null, null, null, null, null]; // what the five knobs turn now: { k, idx } | null

  // lights
  const swLeds = MX.sw.x.map((x) => {
    const glow = se('circle', { cx: x, cy: MX.sw.ledY, r: 36, fill: 'url(#mxglow)', opacity: 0, class: 'mx-glow' });
    const dot = se('circle', { cx: x, cy: MX.sw.ledY, r: MX.sw.ledR + 2, fill: 'url(#mxled)', opacity: 0, class: 'mx-led' });
    svg.append(glow, dot);
    return { glow, dot };
  });
  const mxLeds = MX.matrix.x.map((x) => {
    const glow = se('circle', { cx: x, cy: MX.matrix.ledY, r: 30, fill: 'url(#mxglow)', opacity: 0, class: 'mx-glow' });
    const dot = se('circle', { cx: x, cy: MX.matrix.ledY, r: MX.matrix.ledR + 2, fill: 'url(#mxled)', opacity: 0, class: 'mx-led' });
    const ring = se('circle', { cx: x, cy: MX.matrix.ledY, r: MX.matrix.ledR + 12, class: 'mx-sel', opacity: 0 });
    svg.append(glow, dot, ring);
    return { glow, dot, ring };
  });
  const rings = MX.knob.x.map((x) => {
    const track = se('path', { d: arc(x, MX.knob.y, MX.knob.ring, -135, 135), class: 'mx-track' });
    const val = se('path', { class: 'mx-val' });
    const dot = se('circle', { r: 6, class: 'mx-dot' });
    svg.append(track, val, dot);
    return { track, val, dot };
  });
  const bankNum = se('text', { x: MX.bank.x, y: 412, 'text-anchor': 'middle', class: 'mx-banknum' });
  svg.append(bankNum);
  el.append(svg, lcd);

  // invisible buttons over the picture's
  const hit = (cls, cx, cy, w, hh, label, fn, extra = {}) => {
    const b = h(`button.mx-hit.${cls}`, { type: 'button', style: place(cx, cy, w, hh), 'aria-label': label, title: label, ...extra });
    b.onclick = fn;
    el.append(b);
    return b;
  };
  const sw = MX.sw.x.map((x, i) => hit('mx-sw', x, MX.sw.y, MX.sw.size, MX.sw.size, `Footswitch ${i + 1}`, () => press(i), { 'data-sw': String(i + 1) }));
  hit('mx-bank', MX.bank.x, MX.bank.up, MX.bank.size, MX.bank.size, 'Bank up: the next five presets (then press a switch to play one) · Page Up', () => bankKey(1), { 'data-bank': 'up' });
  hit('mx-bank', MX.bank.x, MX.bank.down, MX.bank.size, MX.bank.size, 'Bank down: the five before (then press a switch to play one) · Page Down', () => bankKey(-1), { 'data-bank': 'down' });
  const mxBtn = MX.matrix.x.map((x, i) => hit('mx-fx', x, MX.matrix.y, MX.matrix.w, MX.matrix.h, `${BLOCK_WORDS[i]}: shows its controls on the knobs (adds one if the sound has none). The light says it is on.`, () => pickBlock(i), { 'data-fx': BLOCKS[i] }));
  const B = MX.btn;
  const small = (name, c, label, fn) => hit('mx-btn', c[0], c[1], B.w, B.h, label, fn, { 'data-btn': name });
  small('edit', B.edit, 'Edit: show an effect’s controls on the knobs (press again to go back to the amp)', editKey);
  small('store', B.store, 'Store: keep this sound as one of your 50 presets, or on a tone key', storeKey);
  small('tap', B.tap, 'Tap: tap the beat twice or more to set the delay time', tapKey);
  const modeBtn = small('mode', B.mode, 'Mode: PRESET (the switches pick sounds) or STOMP (the switches turn the first five effects on and off)', modeKey);
  small('left', B.left, 'Previous effect (◀)', () => arrowKey(-1));
  small('right', B.right, 'Next effect (▶)', () => arrowKey(1));
  const kn = MX.knob.x.map((x, i) => {
    const b = h('button.mx-hit.mx-knob', { type: 'button', role: 'slider', style: place(x, MX.knob.y, MX.knob.size), 'data-knob': String(i + 1) });
    wireKnob(b, i);
    el.append(b);
    return b;
  });
  el.append(say);

  // ------------------------------------------------------------ state --
  const kind = () => kindNow();
  const banks = () => banksFor(kind());
  const bankIdx = () => {
    const bs = banks();
    const i = bs.findIndex((b) => b.set === pos.set && b.n === pos.bank);
    return i < 0 ? 0 : i;
  };
  const presetAt = (set, n) => {
    if (set === 'F') {
      const e = factoryList(kind())[n - 1];
      return e ? { src: `F${pad2(n)}`, name: e.name, after: e.after || '', make: () => famousTone(e) } : null;
    }
    const p = USER[String(n)];
    return p ? { src: `U${pad2(n)}`, name: p.name, after: 'Your own preset', make: () => ({ ...p, gear: p.gear.map((g) => ({ ...g, knobs: { ...(g.knobs || {}) } })) }) } : null;
  };
  const bankItems = () => {
    const b = banks()[bankIdx()];
    return [0, 1, 2, 3, 4].map((i) => ({ n: b.first + i, p: presetAt(b.set, b.first + i) }));
  };
  const savePos = () => {
    try {
      localStorage.setItem(POS, JSON.stringify(pos));
    } catch (_) {}
  };
  function showScreen(s, ms) {
    screen = s;
    clearTimeout(screenTimer);
    if (ms) screenTimer = setTimeout(() => {
      if (screen === s) screen = null;
      redraw();
    }, ms);
    redraw();
  }
  const note = (text, ms = 2800) => showScreen({ kind: 'note', text }, ms);

  // ------------------------------------------------------------ actions --
  function play(set, n) {
    const p = presetAt(set, n);
    if (!p) return note(set === 'F' ? `F${pad2(n)} is empty: more factory presets are coming.` : `U${pad2(n)} is empty. Make a sound, then press STORE.`);
    const tone = p.make();
    tone.mfx = { src: p.src, after: p.after, edited: false };
    tone.fromLabel = `MX-50 ${p.src}`;
    tone.gel = '#98cfee';
    pend = null;
    clearTimeout(pendTimer);
    screen = null;
    taps = [];
    markUsed();
    pendT = performance.now();
    toneToast(p.src, p.name, rig.setLiveTone(tone));
    redraw();
  }

  function press(i) {
    if (screen && (screen.kind === 'store' || screen.kind === 'add')) screen = null;
    if (mode === 'stomp') {
      const t = curTone();
      const g = t && stompPieces(t)[i];
      if (!g) return note('Nothing on this switch: this sound has fewer effects.');
      const idx = orderedGear(t).indexOf(g);
      edit((w) => {
        const x = orderedGear(w)[idx];
        if (x.bypass) delete x.bypass;
        else x.bypass = true;
      });
      return redraw();
    }
    const b = banks()[bankIdx()];
    play(b.set, b.first + i);
  }

  function bankKey(dir) {
    if (screen && screen.kind === 'store') {
      const lim = screen.to === 'U' ? USER_SLOTS : SLOT_COUNT;
      const lo = screen.to === 'U' ? 1 : 2;
      screen = { ...screen, n: screen.n + dir > lim ? lo : screen.n + dir < lo ? lim : screen.n + dir, armed: false };
      return redraw();
    }
    if (screen && screen.kind === 'add') {
      const n = addChoices(screen.block, kind()).length || 1;
      screen = { ...screen, i: (screen.i + dir + n) % n };
      return redraw();
    }
    const bs = banks();
    const b = bs[(bankIdx() + dir + bs.length) % bs.length];
    pos = { set: b.set, bank: b.n };
    savePos();
    showScreen({ kind: 'bank' }, 3200);
  }

  function modeKey() {
    mode = mode === 'preset' ? 'stomp' : 'preset';
    if (screen && screen.kind !== 'note') screen = null;
    sel = null;
    note(mode === 'stomp' ? 'STOMP: the switches turn effects on and off.' : 'PRESET: the switches pick sounds.', 2200);
  }

  function pickBlock(i) {
    if (screen && screen.kind === 'add' && screen.block === i) return addGear();
    if (screen && screen.kind === 'store') screen = null;
    if (sel === i && piecesOf(curTone() || {}, i).length > 1) sub = (sub + 1) % piecesOf(curTone(), i).length;
    else sub = 0;
    sel = i;
    const t = curTone();
    if (t && !piecesOf(t, i).length) {
      if (i === 3 || i === 4) {
        screen = null;
        return note(`This sound has no ${BLOCKS[i].toLowerCase()}.`);
      }
      return showScreen({ kind: 'add', block: i, i: 0 });
    }
    screen = null;
    redraw();
  }

  function addGear() {
    const s = screen;
    screen = null;
    const key = addChoices(s.block, kind())[s.i];
    if (!key) return redraw();
    const slot = slotForNew(key);
    if (edit((w) => w.gear.push({ slot, key, knobs: {}, order: (w.gear.reduce((m, g) => Math.max(m, g.order || 0), 0) || 0) + 1 }))) {
      sub = 0;
      sel = s.block;
    }
    redraw();
  }

  function editKey() {
    if (screen && screen.kind !== 'bank') {
      screen = null;
      sel = null;
      return redraw();
    }
    screen = null;
    if (sel !== null) sel = null;
    else {
      const t = curTone();
      sel = t && piecesOf(t, 3).length ? 3 : t ? Math.max(0, orderedGear(t).map(blockOf).find((b) => b >= 0) ?? 3) : 3;
      sub = 0;
    }
    redraw();
  }

  function arrowKey(dir) {
    if (screen && screen.kind === 'store') {
      screen = { ...screen, to: dir > 0 ? 'K' : 'U', n: dir > 0 ? Math.max(2, Math.min(SLOT_COUNT, screen.nK || 2)) : screen.nU || 1, armed: false };
      return redraw();
    }
    if (screen && screen.kind === 'add') return bankKey(dir);
    screen = null;
    sel = sel === null ? (dir > 0 ? 0 : 7) : (sel + dir + 8) % 8;
    sub = 0;
    const t = curTone();
    if (t && !piecesOf(t, sel).length && sel !== 3 && sel !== 4) return showScreen({ kind: 'add', block: sel, i: 0 });
    redraw();
  }

  function tapKey() {
    const t = curTone();
    if (!t) return;
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2500) taps = [];
    taps.push(now);
    taps = taps.slice(-5);
    if (taps.length < 2) return note('TAP: keep tapping the beat.', 2500);
    const gaps = taps.slice(1).map((v, i) => v - taps[i]);
    const ms = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const dly = piecesOf(t, 6)[0];
    if (!dly) return note('No delay in this sound. Press DELAY to add one.');
    const idx = orderedGear(t).indexOf(dly);
    const tk = knobsOf(dly).find((k) => /time/i.test(k.name));
    if (!tk) return note('This delay has no time control.');
    const v = clamp(Math.round(ms), tk.min, tk.max);
    edit((w) => {
      const x = orderedGear(w)[idx];
      x.knobs = { ...x.knobs, [tk.key]: v };
    });
    showScreen({ kind: 'note', text: `TAP: delay ${v} ms (${Math.round(60000 / ms)} beats a minute)` }, 3000);
  }

  function storeKey() {
    const t = curTone();
    if (!t) return;
    const m = curMfx();
    if (!screen || screen.kind !== 'store') {
      const mine = m && /^U\d+$/.test(m.src) ? Number(m.src.slice(1)) : 0;
      let nU = mine;
      for (let n = 1; !nU && n <= USER_SLOTS; n++) if (!USER[String(n)]) nU = n;
      let nK = 2;
      for (let n = 2; n <= SLOT_COUNT; n++) if (!bySlot(n)) {
        nK = n;
        break;
      }
      return showScreen({ kind: 'store', to: 'U', n: nU || 1, nU: nU || 1, nK, armed: false });
    }
    const s = screen;
    const occupied = s.to === 'U' ? USER[String(s.n)] : bySlot(s.n);
    if (occupied && !s.armed) {
      screen = { ...s, armed: true };
      return redraw();
    }
    doStore(s, t);
  }

  async function doStore(s, t) {
    const name = String(curName() || 'My sound').slice(0, 40);
    try {
      if (s.to === 'U') {
        const saved = await api.multifx.save(s.n, { name, kind: t.kind, gear: orderedGear(t), cabId: t.cabId || null, ir: t.ir || null, autoCab: t.autoCab !== false, capture: t.capture || null });
        USER[String(s.n)] = saved;
        const again = { ...cloneTone(t), name, mfx: { src: `U${pad2(s.n)}`, after: 'Your own preset', edited: false }, fromLabel: `MX-50 U${pad2(s.n)}`, gel: '#98cfee' };
        pos = { set: 'U', bank: Math.ceil(s.n / PER_BANK) };
        savePos();
        pend = null;
        pendT = performance.now();
        rig.setLiveTone(again);
        screen = null;
        emit('multifx');
        note(`STORED as U${pad2(s.n)}: ${name}`, 2800);
      } else {
        const made = await saveNewTone({ name: curName() || '', kind: t.kind, gear: orderedGear(t), slot: null, from: null, ir: t.ir || null, autoCab: t.autoCab !== false, capture: t.capture || null, cabId: t.cabId || null });
        if (!made) return;
        await assignSlot(made.id, s.n);
        pend = null;
        screen = null;
        useTone(made.id);
        note(`On key ${slotKeyWords(s.n)}: ${made.name}`, 2800);
      }
    } catch (e) {
      note(`Not stored: ${(e && e.message) || 'something went wrong.'}`, 4000);
    }
  }

  // ----------------------------------------------------------- knobs --
  function wireKnob(b, i) {
    const k = () => knobs[i] && knobs[i].k;
    const step = (kk) => (kk.labels ? 1 : kk.step || (kk.max - kk.min >= 20 ? 1 : (kk.max - kk.min) / 100));
    const fromT = (kk, t) => (kk.log && kk.min > 0 ? kk.min * Math.pow(kk.max / kk.min, t) : kk.min + t * (kk.max - kk.min));
    const set = (nv) => {
      const kk = k();
      if (!kk || !Number.isFinite(nv)) return;
      const st = step(kk);
      nv = clamp(kk.log ? nv : kk.min + Math.round((nv - kk.min) / st) * st, kk.min, kk.max);
      if (nv === kk.value) return;
      const idx = knobs[i].idx;
      if (edit((w) => {
        const g = orderedGear(w)[idx];
        if (g) g.knobs = { ...g.knobs, [kk.key]: nv };
      })) {
        screen = screen && screen.kind === 'note' ? null : screen;
        refresh();
        redraw();
      }
    };
    let raw = 0;
    knobDrag(b, {
      start: () => {
        if (!k() || !curTone()) return false;
        if (!isMine() && !pend && rig.autoSong) return false;
        raw = k().value;
      },
      move: (px, ev) => {
        const kk = k();
        if (!kk) return;
        const fine = ev.shiftKey ? 600 : 160;
        if (kk.log && kk.min > 0) raw = fromT(kk, clamp(share(kk, raw) + px / fine, 0, 1));
        else raw = clamp(raw + (px / fine) * (kk.max - kk.min), kk.min, kk.max);
        set(raw);
      },
      end: () => {},
    });
    const nudge = (n) => {
      const kk = k();
      if (!kk) return;
      set(kk.log && kk.min > 0 ? fromT(kk, clamp(share(kk, kk.value) + n * 0.01, 0, 1)) : kk.value + n * step(kk));
    };
    b.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        nudge(-Math.sign(e.deltaY) * (e.shiftKey ? 1 : 3));
      },
      { passive: false }
    );
    b.addEventListener('keydown', (e) => {
      const key = e.key;
      if (key === 'ArrowUp' || key === 'ArrowRight') nudge(e.shiftKey ? 10 : 1);
      else if (key === 'ArrowDown' || key === 'ArrowLeft') nudge(e.shiftKey ? -10 : -1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    b.addEventListener('dblclick', () => {
      const kk = k();
      if (kk) set(Number(kk.def));
    });
  }

  // ------------------------------------------------------------- drawing --
  function refresh() {
    const t = curTone();
    knobs = [null, null, null, null, null];
    if (!t) return;
    const list = orderedGear(t);
    let g = null;
    let ks = [];
    if (sel === null) {
      g = list.find((x) => x.slot === 'amp') || null;
      ks = ampFive(g);
    } else {
      g = piecesOf(t, sel)[sub] || null;
      ks = pieceFive(g);
    }
    if (!g) return;
    const idx = list.indexOf(g);
    knobs = ks.map((k) => (k ? { k, idx } : null));
  }

  function redraw() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
  }

  function draw() {
    if (!el.isConnected || !el.offsetWidth) return;
    const kd = kind();
    if (kd !== lastKind) {
      lastKind = kd;
      if (!banks().some((b) => b.set === pos.set && b.n === pos.bank)) pos = { set: 'F', bank: 1 };
    }
    const t = curTone();
    const m = curMfx();
    const src = m ? m.src : '';
    if (src !== lastSrc) {
      // the playing sound changed (a switch on either copy, a key, the tone menu): the unit goes to its bank
      lastSrc = src;
      if (/^[FU]\d+$/.test(src)) {
        const n = Number(src.slice(1));
        const bn = Math.ceil(n / PER_BANK);
        if (banks().some((b) => b.set === src[0] && b.n === bn)) pos = { set: src[0], bank: bn };
      }
    }
    refresh();

    // lights
    const items = bankItems();
    const stomp = t ? stompPieces(t) : [];
    MX.sw.x.forEach((_, i) => {
      let lit = false;
      let label;
      if (mode === 'stomp') {
        const g = stomp[i];
        lit = !!g && !g.bypass;
        label = g ? `Switch ${i + 1}: ${gearName(g.key)} ${g.bypass ? 'off' : 'on'}` : `Switch ${i + 1}: nothing`;
      } else {
        const it = items[i];
        lit = !!src && !!it.p && it.p.src === src;
        label = `Switch ${i + 1}: ${it.p ? `${it.p.src} ${it.p.name}` : 'empty'}`;
      }
      swLeds[i].dot.setAttribute('opacity', lit ? 1 : 0);
      swLeds[i].glow.setAttribute('opacity', lit ? 1 : 0);
      sw[i].setAttribute('aria-pressed', String(lit));
      sw[i].setAttribute('aria-label', label);
      sw[i].title = label;
    });
    BLOCKS.forEach((_, i) => {
      const ps = t ? piecesOf(t, i) : [];
      const lit = ps.some((g) => !g.bypass);
      mxLeds[i].dot.setAttribute('opacity', lit ? 1 : 0);
      mxLeds[i].glow.setAttribute('opacity', lit ? 1 : 0);
      mxLeds[i].ring.setAttribute('opacity', sel === i ? 1 : 0);
      mxBtn[i].setAttribute('aria-pressed', String(sel === i));
      mxBtn[i].setAttribute('data-used', ps.length ? '1' : '0');
    });
    bankNum.textContent = `${pos.set}${pos.bank}`;
    modeBtn.setAttribute('data-mode', mode);

    // the five knobs
    rings.forEach((r, i) => {
      const kk = knobs[i] && knobs[i].k;
      kn[i].classList.toggle('dim', !kk);
      if (!kk) {
        r.val.setAttribute('d', '');
        r.dot.setAttribute('opacity', 0);
        r.track.setAttribute('opacity', 0.18);
        kn[i].setAttribute('aria-label', 'Knob (no control)');
        kn[i].removeAttribute('aria-valuenow');
        kn[i].title = t ? 'Nothing to turn here' : 'Pick a preset first';
        return;
      }
      const tt = clamp(share(kk, kk.value), 0, 1);
      const a = -135 + 270 * tt;
      r.track.setAttribute('opacity', 1);
      r.val.setAttribute('d', tt > 0.004 ? arc(MX.knob.x[i], MX.knob.y, MX.knob.ring, -135, a) : '');
      const [dx, dy] = polar(MX.knob.x[i], MX.knob.y, MX.knob.ring, a);
      r.dot.setAttribute('cx', dx.toFixed(1));
      r.dot.setAttribute('cy', dy.toFixed(1));
      r.dot.setAttribute('opacity', 1);
      const txt = knobText(kk, kk.value);
      kn[i].setAttribute('aria-label', `${kk.name} ${txt}`);
      kn[i].setAttribute('aria-valuemin', String(kk.min));
      kn[i].setAttribute('aria-valuemax', String(kk.max));
      kn[i].setAttribute('aria-valuenow', String(kk.value));
      kn[i].setAttribute('aria-valuetext', txt);
      kn[i].title = `${kk.name} ${txt}: drag up or right for more, down or left for less (Shift for fine), or scroll · double-click to reset`;
    });
    drawLcd(t, m);
  }

  // the screen: drawn in 1054 × 156 steps whatever the size, with an LCD dot grid cut over it
  const lay = document.createElement('canvas');
  function drawLcd(t, m) {
    const rect = lcd.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.max(200, Math.round(rect.width * dpr));
    const ph = Math.round((pw * LCD.h) / LCD.w);
    if (lcd.width !== pw || lcd.height !== ph) {
      lcd.width = lay.width = pw;
      lcd.height = lay.height = ph;
    }
    const sc = pw / LCD.w;
    const c = lay.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, pw, ph);
    c.setTransform(sc, 0, 0, sc, 0, 0);
    c.textBaseline = 'alphabetic';
    const MONO = '"Consolas","DejaVu Sans Mono","Menlo","Courier New",monospace';
    const font = (px, w = 700) => `${w} ${px}px ${MONO}`;
    const fit = (text, maxW, px, min = 14) => {
      c.font = font(px);
      while (c.measureText(text).width > maxW && px > min) {
        px -= 2;
        c.font = font(px);
      }
      let s = text;
      while (s.length > 1 && c.measureText(s).width > maxW) s = `${s.slice(0, -2)}…`;
      return { t: s, px };
    };
    const box = (x, y, w, hh, text, px) => {
      c.fillStyle = BOX;
      c.fillRect(x, y, w, hh);
      c.fillStyle = INK;
      const f = fit(text, w - 12, px, 16);
      c.font = font(f.px);
      c.textAlign = 'center';
      c.fillText(f.t, x + w / 2, y + hh - Math.round(hh * 0.2));
      c.textAlign = 'left';
    };
    const text = (s, x, y, px, a = 1, align = 'left', maxW = 0) => {
      const f = maxW ? fit(s, maxW, px) : { t: s, px };
      c.fillStyle = TEXT;
      c.globalAlpha = a;
      c.font = font(f.px);
      c.textAlign = align;
      c.fillText(f.t, x, y);
      c.textAlign = 'left';
      c.globalAlpha = 1;
    };
    const kx = (i) => MX.knob.x[i] - LCD.x;
    let said = '';
    let knobRow = true;

    const name = curName() || 'Tone';
    const slotNow = activeSlot();
    const tag = m && m.src ? m.src : rig.mode === 'song' ? 'SONG' : rig.mode === 'live' ? 'LIVE' : slotNow ? `P${pad2(slotNow)}` : 'TONE';
    const head = (boxText, title) => {
      box(18, 6, 120, 42, boxText, 36);
      text(title, 160, 42, 42, 1, 'left', 590);
    };
    const s = screen;

    if (s && s.kind === 'bank') {
      const b = banks()[bankIdx()];
      box(18, 8, 160, 42, `${b.set === 'F' ? 'FACTORY' : 'USER'} ${b.n}`, 30);
      text(b.name, 200, 44, 40, 1, 'left', 600);
      const its = bankItems();
      its.forEach((it, i) => {
        const x = 14 + i * 206;
        const on = !!m && !!it.p && it.p.src === m.src;
        if (on) {
          c.fillStyle = BOX;
          c.fillRect(x - 4, 66, 198, 40);
        }
        c.fillStyle = on ? INK : TEXT;
        c.globalAlpha = it.p ? 1 : 0.4;
        const f = fit(`${i + 1} ${it.p ? it.p.name : 'empty'}`, 190, 24, 14);
        c.font = font(f.px);
        c.fillText(f.t, x, 94);
        c.globalAlpha = 1;
      });
      text(`${b.set}${pad2(b.first)}–${b.set}${pad2(b.first + 4)} · press a switch to play`, 18, 142, 20, 0.7);
      said = `${b.set === 'F' ? 'Factory' : 'User'} bank ${b.n}, ${b.name}`;
      knobRow = false;
    } else if (s && s.kind === 'note') {
      box(18, 8, 120, 42, 'INFO', 34);
      text(s.text, 18, 98, 32, 1, 'left', 1010);
      said = s.text;
      knobRow = false;
    } else if (s && s.kind === 'store') {
      const dest = s.to === 'U' ? `U${pad2(s.n)}` : `KEY ${slotKeyWords(s.n)}`;
      box(18, 8, 150, 42, 'STORE', 36);
      text(`to ${dest}`, 190, 44, 40, 1, 'left', 800);
      const occ = s.to === 'U' ? USER[String(s.n)] : bySlot(s.n);
      let line = `Name: ${name}`;
      if (occ) line = s.armed ? `Replace "${occ.name}"? Press STORE again.` : `${dest} holds "${occ.name}". STORE replaces it.`;
      else line = `${dest} is empty. Press STORE to keep "${name}".`;
      text(line, 18, 92, 28, 1, 'left', 1010);
      text('▲▼ pick the place · ◀ your presets · ▶ a tone key · EDIT cancels', 18, 140, 20, 0.7, 'left', 1010);
      said = `Store to ${dest}`;
      knobRow = false;
    } else if (s && s.kind === 'add') {
      const list = addChoices(s.block, kind());
      const pick = list[s.i];
      box(18, 8, 120, 42, 'ADD', 36);
      text(`${BLOCKS[s.block]}: ${pick ? gearName(pick) : 'nothing to add'}`, 160, 44, 40, 1, 'left', 800);
      text(`Not in this sound. ◀▶ choose (${list.length ? s.i + 1 : 0} of ${list.length}) · press ${BLOCKS[s.block]} again to add it`, 18, 98, 24, 1, 'left', 1010);
      text('EDIT cancels', 18, 140, 20, 0.7);
      said = `Add ${pick ? gearName(pick) : 'nothing'} to ${BLOCKS[s.block]}`;
      knobRow = false;
    } else {
      head(tag, name);
      // right: PRESET or STOMP, and EDITED
      let right = LCD.w - 18;
      if (m && m.edited) {
        box(right - 150, 8, 150, 38, 'EDITED', 28);
        right -= 164;
      }
      text(mode === 'stomp' ? 'STOMP' : 'PRESET', right, 42, 28, 0.8, 'right');
      if (sel !== null) {
        const ps = t ? piecesOf(t, sel) : [];
        const g = ps[sub];
        text(`${BLOCKS[sel]}  ${g ? gearName(g.key) : '—'}${ps.length > 1 ? `  (${sub + 1} of ${ps.length})` : ''}${g && g.bypass ? '  OFF' : ''}`, 18, 82, 31, 1, 'left', 1010);
        if (g && !knobs.some(Boolean)) text('no controls', 18, 130, 26, 0.6);
        said = `${name}. ${BLOCKS[sel]}: ${g ? gearName(g.key) : 'none'}`;
      } else if (mode === 'stomp') {
        const pcs = t ? stompPieces(t) : [];
        for (let i = 0; i < 5; i++) {
          const g = pcs[i];
          const x = 18 + i * 202;
          if (!g) {
            text('–', x, 82, 31, 0.3);
            continue;
          }
          const f = fit(`${gearAbbr(g)}`, 100, 31, 18);
          text(f.t, x, 82, f.px, g.bypass ? 0.35 : 1);
          text(g.bypass ? 'off' : 'ON', x + 104, 82, 26, g.bypass ? 0.35 : 0.95);
        }
        said = `${name}. Stomp: ${pcs.map((g) => `${gearAbbr(g)} ${g.bypass ? 'off' : 'on'}`).join(', ')}`;
      } else {
        let line;
        if (m && m.after) line = m.after;
        else if (!usedBefore()) line = 'Pick a sound: press 1–5 · BANK for more styles';
        else if (!t) line = 'Pick a sound: press 1–5 · BANK for more styles';
        else if (rig.mode === 'song') line = 'The song’s own tone · press 1–5 to play a preset';
        else if (rig.mode === 'live') line = 'Trying a tone · turn a knob to change it';
        else line = 'Your tone · turn a knob to change it';
        text(line, 18, 82, 31, 0.95, 'left', 1010);
        said = `${/^[FU]\d+$/.test(tag) || /^P\d+$/.test(tag) ? `${tag} ` : ''}${name}. ${line}${m && m.edited ? ' Edited.' : ''}`;
      }
    }

    // the knobs' names and values, right above each knob
    if (knobRow) {
      for (let i = 0; i < 5; i++) {
        const kk = knobs[i] && knobs[i].k;
        const nm = sel === null ? AMP_FIVE[i][0] : kk ? kk.name : '';
        if (!nm) continue;
        const w = 220;
        c.globalAlpha = kk ? 1 : 0.3;
        const f = fit(nm.toUpperCase(), w, 27, 16);
        c.fillStyle = TEXT;
        c.font = font(f.px);
        c.textAlign = 'center';
        // keep the text inside the glass: the outer columns slide in a little
        const inside = (t) => Math.min(Math.max(kx(i), 14 + c.measureText(t).width / 2), MX.lcd.w - 14 - c.measureText(t).width / 2);
        c.fillText(f.t, inside(f.t), 114);
        if (kk) {
          const v = fit(knobText(kk, kk.value), w, 40, 20);
          c.font = font(v.px);
          c.fillText(v.t, inside(v.t), 150);
        }
        c.globalAlpha = 1;
        c.textAlign = 'left';
      }
    }

    // the dot grid of the glass, cut over the letters
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'destination-out';
    const g = Math.max(2, Math.round(3 * sc));
    c.fillStyle = 'rgba(0,0,0,0.28)';
    for (let x = g - 1; x < pw; x += g) c.fillRect(x, 0, 1, ph);
    for (let y = g - 1; y < ph; y += g) c.fillRect(0, y, pw, 1);
    c.globalCompositeOperation = 'source-over';

    const mm = lcd.getContext('2d');
    mm.setTransform(1, 0, 0, 1, 0, 0);
    mm.clearRect(0, 0, pw, ph);
    mm.shadowColor = 'rgba(200,240,255,0.7)';
    mm.shadowBlur = 3 * sc;
    mm.drawImage(lay, 0, 0);
    mm.shadowBlur = 0;
    if (said !== say.textContent) say.textContent = said;
    lcd.dataset.text = said;
  }

  // follow the app: the rig (any change to what plays) and the user presets
  rig.addEventListener('change', redraw);
  rig.addEventListener('loop', redraw);
  on('tones', redraw);
  on('multifx', redraw);
  if (typeof ResizeObserver === 'function') new ResizeObserver(redraw).observe(el);
  // the keyboard: Tab to a button and press Enter or Space; Page Up and Page Down change bank; Escape goes back
  el.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'PageUp') bankKey(1);
    else if (e.key === 'PageDown') bankKey(-1);
    else if (e.key === 'Escape' && (screen || sel !== null)) {
      screen = null;
      sel = null;
      redraw();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
  el.redraw = redraw;
  /** Shows the first factory bank and puts the focus on switch 1, so one click or Enter plays a sound. */
  el.ready = () => {
    const f = banks()[0];
    pos = { set: f.set, bank: f.n };
    savePos();
    mode = 'preset';
    sel = null;
    screen = null;
    redraw();
    sw[0].focus({ preventScroll: true });
  };
  el.canSave = () => !!curTone();
  el.state = () => {
    const m = curMfx();
    return { set: pos.set, bank: pos.bank, mode, sel, screen: screen && screen.kind, src: m ? m.src : '', edited: !!(m && m.edited), kind: kind(), text: lcd.dataset.text || '' };
  };
  redraw();
  return el;
}

// ---------------------------------------------------------- the panel --
const panels = new Set();
const isOpen = () => {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch (_) {
    return true;
  }
};
const remember = (open) => {
  try {
    localStorage.setItem(KEY, open ? '1' : '0');
  } catch (_) {}
};

/** Keeps what you hear in Your tones (and, if you like, on a tone key): a small box asks for the name. */
function saveAsTone() {
  const t = curTone();
  if (!t) return;
  const input = h('input.input', { type: 'text', maxlength: String(NAME_MAX), placeholder: 'Name your tone', 'aria-label': 'Name' });
  input.value = suggestName(curName(), tonelib.list || []);
  const pick = h('select', { 'aria-label': 'Put it on a key' });
  pick.append(h('option', { value: '', text: 'No key: just keep it in Your tones' }));
  for (let n = 2; n <= SLOT_COUNT; n++) {
    const there = bySlot(n);
    pick.append(h('option', { value: String(n), text: `Key ${slotKeyWords(n)}${there ? ` (now ${there.name})` : ' (empty)'}` }));
  }
  const cancel = h('button.btn', { type: 'button', text: 'Cancel' });
  const go = h('button.btn.primary', { type: 'button', text: 'Save as a tone' });
  const m = modal({
    title: 'Save as a tone',
    body: h('div.mx-save', null, h('label', null, h('span', { text: 'Name' }), input), h('label', null, h('span', { text: 'Put it on a key (optional)' }), pick)),
    footer: [cancel, go],
  });
  cancel.onclick = () => m.close();
  go.onclick = async () => {
    const bad = nameProblem(input.value, tonelib.list || []);
    if (bad) return toast({ title: 'About the name', message: bad, kind: 'info', timeout: 3500 }), input.focus();
    go.disabled = true;
    try {
      const made = await saveTone({ name: input.value.trim(), kind: t.kind, gear: orderedGear(t).map((g) => ({ ...g, knobs: { ...(g.knobs || {}) } })), slot: null, from: null, ir: t.ir || null, autoCab: t.autoCab !== false, capture: t.capture || null, cabId: t.cabId || null });
      if (pick.value) await assignSlot(made.id, Number(pick.value));
      pend = null;
      useTone(made.id);
      emit('tones');
      m.close();
      toast({ title: pick.value ? `Saved as a tone, on key ${slotKeyWords(Number(pick.value))}` : 'Saved in Your tones' });
    } catch (e) {
      go.disabled = false;
      toast({ title: 'Not saved', message: (e && e.message) || 'Something went wrong.', kind: 'bad' });
    }
  };
  input.select();
}

const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The unit as a collapsible panel (remembered open or closed, shared by Jam and Tones). */
export function multifxPanel() {
  const board = multifx();
  const head = h('button.mxp-head', { type: 'button', 'aria-expanded': 'true' });
  const body = h('div.mxp-body', null, board);
  const save = h('button.btn.mxp-save', { type: 'button', text: 'Save as a tone', title: 'Keep this sound in Your tones (and put it on a key if you like)' });
  save.onclick = saveAsTone;
  const foot = h('div.mxp-foot', null, save, h('span.mxp-note', { text: 'STORE keeps it as one of the 50 presets on the unit. Save as a tone keeps it with your own tones.' }));
  const root = h('section.mxp', { 'aria-label': 'MX-50 multi-effects' }, head, body, foot);
  const set = (open) => {
    head.setAttribute('aria-expanded', String(open));
    head.innerHTML = `<span class="mxp-chev">${icon(open ? 'chevron' : 'chevronRight')}</span><span class="mxp-title">MX-50 multi-effects</span><span class="mxp-hint">Presets for any style · pick one and play</span>`;
    body.hidden = !open;
    foot.hidden = !open;
    if (!open) root.classList.remove('mxp-big');
    if (open) requestAnimationFrame(() => board.redraw());
  };
  const sync = () => {
    save.disabled = !board.canSave();
  };
  rig.addEventListener('change', sync);
  on('tones', sync);
  head.onclick = () => {
    const open = head.getAttribute('aria-expanded') !== 'true';
    remember(open);
    for (const p of panels) p.set(open);
  };
  /** Opens the panel: big = the full width of the page, ready = the first factory bank with a switch in focus. */
  root.show = ({ big = false, ready = false } = {}) => {
    remember(true);
    for (const p of panels) p.set(true);
    root.classList.toggle('mxp-big', big);
    sync();
    requestAnimationFrame(() => {
      board.redraw();
      if (ready) board.ready();
      root.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
    });
  };
  root.set = set;
  root.board = board;
  panels.add(root);
  set(isOpen());
  sync();
  return root;
}
