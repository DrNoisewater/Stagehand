/**
 * 4.6: shared pieces for the Gear Showroom and the Create a Tone rig.
 *
 *   gearItems()        every piece of gear, one entry per amp / pedal / rack unit / cabinet family
 *   GEAR_CATS          the shelves the gear sits on (amps, drive, modulation, …)
 *   knobHelp(name)     what a knob does, in plain words (the tooltips)
 *   gearPanel(g, …)    the big view of one piece: its photo with the knobs that turn on it, and
 *                      every knob on the control strip beside it (photo knobs and strip knobs are
 *                      the same controls). Knobs the photo can't show are never faked on it.
 *   micPanel(g, …)     the cabinet's mic: drag it across the speaker, pick the mic, move it back
 * The rig laid out on the board is rigboard.js.
 */
import { h, esc } from './ui.js';
import { gearName } from './gearspec.js';
import { gearPhotoInfo } from './gear-photos.js';
import { gearArt } from './gearart.js';
import { rotaryKnob, gearFaceplate, stepFor, gearKnob, labStrip } from './rigui.js';
import { knobsOf, orderedGear } from './tonelib.js';
import { LOOP_KEY, LOOP_NAME } from './loopswitch.js';
import { homeSlot } from './rigorder.js';

export const CAB_RE = /^(.*)_(57|Condenser|Ribbon|Tube)_(Cone|Edge|OffAxis)$/;
export const MICS = [
  ['57', 'Dynamic', 'The classic stage mic: punchy, a bit of bite'],
  ['Condenser', 'Condenser', 'Detailed and airy: hears everything'],
  ['Ribbon', 'Ribbon', 'Smooth and dark: softens harsh highs'],
  ['Tube', 'Tube', 'Warm and round: thick lows, gentle top'],
];

/** The shelves. A piece sits on exactly one. */
export const GEAR_CATS = [
  { id: 'amps', label: 'Amps', hint: 'Guitar amp heads and combos' },
  { id: 'bassamps', label: 'Bass amps', hint: 'Bass heads, combos and DI boxes' },
  { id: 'cabs', label: 'Cabinets', hint: 'Speakers, and the mic in front of them' },
  { id: 'drive', label: 'Drive & fuzz', hint: 'Overdrive, distortion, fuzz, boosts' },
  { id: 'mod', label: 'Modulation', hint: 'Chorus, flanger, phaser, vibe, tremolo, rotary' },
  { id: 'delay', label: 'Delay', hint: 'Echoes' },
  { id: 'reverb', label: 'Reverb', hint: 'Rooms, halls, springs and plates' },
  { id: 'filter', label: 'Wah & filter', hint: 'Wahs, auto-wahs, envelope filters' },
  { id: 'dynamics', label: 'Comp, gate & EQ', hint: 'Compressors, limiters, gates, EQs' },
  { id: 'pitch', label: 'Pitch & octave', hint: 'Octavers, pitch shifters, harmonizers' },
  { id: 'wacky', label: 'The Lab', hint: 'Fifty-eight strange pedals: voices, monsters, pitch, echoes, freezes, strange rooms, lo-fi and rhythms' },
  { id: 'util', label: 'Switching', hint: 'The Loop switcher (two loops, one footswitch) and the Junction (three paths side by side)' },
  { id: 'rack', label: 'Rack units', hint: 'Studio effects after the cabinet' },
];

/** 4.20: The Lab's own little shelves: similar pedals together (each pedal's `sec` in gear2014.json). */
export const LAB_SECTIONS = [
  { id: 'voices', label: 'Voices and mouths' },
  { id: 'synths', label: 'Synths, monsters and rings' },
  { id: 'pitch', label: 'Pitch and harmony' },
  { id: 'echoes', label: 'Echoes and loops' },
  { id: 'freezes', label: 'Freezes, sustain and slowdowns' },
  { id: 'rooms', label: 'Rooms and skies' },
  { id: 'lofi', label: 'Old, broken and lo-fi' },
  { id: 'shape', label: 'Rhythm, pulse and swirl' },
];

/** 4.20: The Lab's pedals in their shelves, in order: [[label, items], …] (items keep their order). */
export function labSections(list) {
  const out = LAB_SECTIONS.map((c) => [c.label, list.filter((it) => it.lsec === c.id)]);
  const rest = list.filter((it) => !LAB_SECTIONS.some((c) => c.id === it.lsec));
  if (rest.length) out.push(['More', rest]);
  return out.filter(([, items]) => items.length);
}

let ITEMS = null;
let DB = null;

/** Every piece of gear (needs gear2014.json loaded: pass the table from loadGear()). */
export function gearItems(db) {
  if (ITEMS && db === DB) return ITEMS;
  DB = db;
  const out = [];
  const fams = {};
  for (const [key, g] of Object.entries(db || {})) {
    const bass = /^Bass_|^DI_/.test(key);
    if (g.t === 'cab') {
      const m = CAB_RE.exec(key);
      const base = m ? m[1] : key;
      const f = (fams[base] = fams[base] || { key: base, t: 'cab', slot: 'cab', cat: 'cabs', bass: base.startsWith('Bass_'), name: cabFamilyName(g.n), keys: {}, pa: g.c === 'PA' });
      f.keys[m ? `${m[2]}|${m[3]}` : 'any|any'] = key;
      continue;
    }
    let cat;
    if (g.t === 'amp') cat = bass ? 'bassamps' : 'amps';
    else if (g.t === 'rack') cat = 'rack';
    else cat = { Distortion: 'drive', Modulation: 'mod', Tremolo: 'mod', Delay: 'delay', Reverb: 'reverb', Filter: 'filter', Dynamics: 'dynamics', Pitch: 'pitch', 'The Lab': 'wacky', Utility: 'util' }[g.c] || 'drive';
    // 4.20: The Lab's echoes and rooms go after the amp, like any echo or reverb
    const slot = homeSlot(key);
    out.push({ key, t: g.t, slot, cat, bass, any: !!g.a, name: g.n, sub: g.c, ...(g.sec ? { lsec: g.sec } : {}) });
  }
  out.push({ key: LOOP_KEY, t: 'pedal', slot: 'pre', cat: 'util', bass: false, any: true, name: LOOP_NAME, sub: 'Utility' }); // 4.35: Stagehand's own A/B box
  for (const f of Object.values(fams)) {
    f.defaultKey = f.keys['57|Cone'] || Object.values(f.keys)[0];
    f.sub = f.pa ? 'PA speaker' : 'Cabinet';
    out.push(f);
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  ITEMS = out;
  return out;
}

const cabFamilyName = (n) => String(n || '').replace(/\s*\((Dynamic|Condenser|Ribbon|Tube)[^)]*\)\s*$/i, '').replace(/\s*-\s*(Dynamic|Condenser|Ribbon|Tube).*$/i, '').trim();

/** Where a pedal goes by default: drives, filters, compressors and pitch in front of the amp,
 * modulation, delay and reverb in the amp's loop (after it), like most real rigs. */
export function defaultSlot(cat) {
  return /Modulation|Tremolo|Delay|Reverb/.test(cat || '') ? 'post' : 'pre';
}

/** The photo (or Stagehand's drawing) of a piece, for cards and the board. */
export function gearThumb(key, slot, { full = false } = {}) {
  const p = gearPhotoInfo(key);
  if (p) {
    const img = h('img', { src: `art/gear/${full ? p.file : p.thumb || p.file}`, alt: '', loading: 'lazy', decoding: 'async', draggable: false });
    img.onerror = () => img.replaceWith(h('span.gb-drawing', { html: gearArt({ slot, key }) }));
    return img;
  }
  return h('span.gb-drawing', { html: gearArt({ slot, key }) });
}

// ------------------------------------------------------------ knob help --
const HELP = [
  [/^(gain|drive|distortion|preamp|smash|overdrive)/, 'How hard the sound is pushed: low is clean, high is crunchy and saturated'],
  [/^(vol|volume|loudness|level|master|output|limit$)/, 'How loud this piece is. Turning it up on an old amp also adds grit'],
  [/^bass( boost)?$|^low$|^30hz|^50hz|^63hz|^75hz|^90hz|^100hz/, 'The low end: thump and weight'],
  [/^(mid|midrange|mid-range|lo mid|low-mid|hi mid|high-mid)$|^(180|185|200|250|340|400|460|750|800)hz|^1\.\dkhz/, 'The middle: punch, and how well you cut through a band'],
  [/^(treble|high|bright)$|^(2\.\d|3\.2|5\.7|6\.\d|7\.5|15|16)khz/, 'Brightness and bite'],
  [/^presence/, 'The very top, after the distortion: sparkle and edge'],
  [/^deep/, 'Extra low-end thump'],
  [/punch/, 'Low-mid punch: more is tighter and harder hitting'],
  [/freq|shift|frequency|select|voicing|transition/, 'Which frequencies the knob next to it works on'],
  [/"q"/, 'How narrow the band is: narrow is surgical, wide is musical'],
  [/^tone$|^hi cut|^hifilter|^hi filter/, 'Dark to bright'],
  [/^(mix|blend|balance|clones!)$/, 'How much of the effect you hear against your own dry sound'],
  [/^(rate|speed|mod rate)$/, 'How fast it moves'],
  [/^(depth|mod depth|intensity)$/, 'How deep the movement is'],
  [/^(feedback|regen\.?)$/, 'How many echoes: high keeps repeating'],
  [/^time( left| right)?$|^delay$/, 'Time between echoes (or how long the reverb lasts)'],
  [/^decay$/, 'How long the reverb rings out'],
  [/^diffusion$/, 'How smooth the reverb is: low sounds like separate echoes'],
  [/^(compression|ratio|sustain)$/, 'How much it squeezes loud and soft notes together'],
  [/^threshold$/, 'How loud a note has to be before this kicks in'],
  [/attack/, 'How fast it reacts when you hit a note'],
  [/release|recovery/, 'How fast it lets go after a note'],
  [/sensitiv/, 'How strongly it follows how hard you pick'],
  [/^pedal/, 'Where the rocking pedal sits (heel to toe)'],
  [/auto-mode/, 'Moves by itself when on, or stays where you set it'],
  [/filter type|waveform|^wave$|^voice$/, 'The shape or flavor of the effect'],
  [/^resonance$/, 'How peaky and vocal the filter sounds'],
  [/low filter|lofilter|lo filter|^lo cut/, 'Cuts low end from the effect so it doesn’t get muddy'],
  [/^(pitch|pitch 1|octave-up!)$/, 'How far up or down the extra notes are'],
  [/^(enhance|body)$/, 'Adds fullness and clarity'],
  [/^(stereo|pan|spread)$/, 'Where it sits left to right'],
  [/^speaker$/, 'Speaker drive: more is breakup from the speaker itself'],
  [/downsample|bit depth|rectify/, 'Lo-fi: crushes the sound into gritty digital bits'],
  [/^(boost!|funk)$/, 'An extra switch that adds a boost or a scooped funk curve'],
  [/^mic position/, 'Where the mic points: center of the speaker (bright) to the edge (warm)'],
  [/^mic distance/, 'How far back the mic is: close is tight and bassy, far adds the room'],
  [/^mic angle/, 'Straight at the speaker, or angled away (smoother highs)'],
  [/^room mic/, 'How much of the second mic further back in the room'],
];

export function knobHelp(name) {
  const n = String(name || '').toLowerCase().trim();
  for (const [re, text] of HELP) if (re.test(n)) return text;
  return 'Turn it and listen';
}

// ------------------------------------------------------------ the panel --
/**
 * Every knob of a piece on one strip, with the footswitches you hold. onKnob(key, value, final).
 * lit(name) says which knobs get the small dot (they are on the photo too).
 * Returns { el, knobs, holds, dispose }.
 */
export function gearStrip(g, { gel = '#c9a560', onKnob, disabled = false, lit = null } = {}) {
  const strip = h('div.gb-strip', { role: 'group', 'aria-label': `${gearName(g.key)} controls` });
  const ks = knobsOf(g);
  for (const k of ks) {
    const knob = gearKnob(k, {
      gel,
      step: stepFor(k.min, k.max),
      onInput: (v) => onKnob && onKnob(k.key, v, false),
      onChange: (v) => onKnob && onKnob(k.key, v, true),
    });
    knob.disabled = disabled;
    const cell = h('div.gb-knob', { title: `${k.name}: ${k.help || knobHelp(k.name)}. Drag up or right for more, down or left for less (Shift for fine), double-click for the default.` }, knob);
    if (lit && lit(k.name.toLowerCase())) cell.classList.add('on-photo');
    strip.append(cell);
  }
  // 4.20: footswitches you hold (The Lab)
  const holds = labStrip(g);
  if (holds.length) strip.append(h('div.gb-holds', null, ...holds));
  if (!ks.length) strip.append(h('p.gb-none', { text: 'Nothing to set on this one: it just does its thing.' }));
  return { el: strip, knobs: ks, holds, dispose: () => holds.forEach((b) => b._dispose && b._dispose()) };
}

/**
 * The big view of one piece in a tone: photo with its turning knobs + the control strip.
 * onKnob(key, value, final) is called as knobs move.
 */
export function gearPanel(g, { gel = '#c9a560', onKnob, disabled = false, bypass = null } = {}) {
  const box = h('div.gb-panel');
  const photo = gearPhotoInfo(g.key);
  const onPhoto = new Set([...Object.keys((photo && photo.knobs) || {}), ...Object.keys((photo && photo.sliders) || {}), ...Object.keys((photo && photo.hsliders) || {}), ...Object.keys((photo && photo.switches) || {}), ...Object.keys((photo && photo.buttons) || {}), ...(photo && photo.pad ? photo.pad.slice(4) : [])]);
  const { el: strip, knobs: ks, dispose } = gearStrip(g, { gel, onKnob, disabled, lit: (name) => onPhoto.has(name) });
  const face = photo ? gearFaceplate(g.key, strip, { enlarged: true, bypass }) : null;
  if (face) {
    face.querySelector('.gear-face-help')?.remove();
    box.append(h('div.gb-photo', { style: { '--ar': String(photo.width / photo.height) } }, face));
  } else box.append(h('div.gb-photo.drawing', { html: gearArt(g) }));
  const note = !ks.length ? '' : onPhoto.size === ks.length ? 'Work the controls on the photo or on the strip: they’re the same controls.' : onPhoto.size ? 'Controls you can’t see on the photo are on the strip.' : 'Set it with the knobs on the strip.';
  box.append(h('div.gb-strip-wrap', null, note ? h('small.gb-note', { text: note }) : '', strip));
  box.dispose = () => (face && face.dispose && face.dispose(), dispose());
  return box;
}

// -------------------------------------------------------------- the mic --
/** Cabinet + mic. Continuous mic knobs live on the cab's gear entry (Mic Position, Mic Distance,
 * Mic Angle, Room Mic); the mic type and the named position stay in its Rocksmith key. */
export const MIC_KNOBS = [
  ['Mic Position', 0, 100],
  ['Mic Distance', 0, 100],
  ['Mic Angle', 0, 100],
  ['Room Mic', 0, 100],
];

export function micDefaults(key) {
  const m = CAB_RE.exec(key || '');
  const pos = m ? m[3] : 'Cone';
  return { 'Mic Position': pos === 'Edge' ? 72 : pos === 'OffAxis' ? 40 : 8, 'Mic Distance': 10, 'Mic Angle': pos === 'OffAxis' ? 70 : 0, 'Room Mic': 0 };
}

export function micValues(g) {
  const d = micDefaults(g.key);
  const k = g.knobs || {};
  const out = {};
  for (const [n] of MIC_KNOBS) out[n] = Number.isFinite(Number(k[n])) ? Number(k[n]) : d[n];
  return out;
}

/**
 * The speaker with the mic in front: drag the mic across the cone (center = bright, edge = warm),
 * the four mic types, and knobs for distance, angle and a room mic.
 * on(patch) → { key?, knobs? }; final tells whether the drag is done.
 */
export function micPanel(g, family, { on, disabled = false, reason = '' } = {}) {
  const box = h('div.gb-mic');
  const m = CAB_RE.exec(g.key);
  const mic = m ? m[2] : '57';
  const v = micValues(g);
  const cone = h('div.mic-cone', { role: 'slider', tabindex: '0', 'aria-label': 'Mic position on the speaker', 'aria-valuemin': '0', 'aria-valuemax': '100' });
  const dot = h('span.mic-dot', { 'aria-hidden': 'true' }, h('i'));
  const ring = h('span.mic-dist', { 'aria-hidden': 'true' });
  cone.append(h('span.mic-dustcap'), h('span.mic-surround'), ring, dot);
  const lbl = h('small.mic-read');
  const paint = () => {
    const p = v['Mic Position'] / 100;
    dot.style.left = `${50 + p * 44}%`;
    dot.style.setProperty('--angle', `${(v['Mic Angle'] / 100) * 45}deg`);
    dot.style.setProperty('--dist', String(1 - v['Mic Distance'] / 140));
    ring.style.setProperty('--d', String(v['Mic Distance'] / 100));
    cone.setAttribute('aria-valuenow', String(Math.round(v['Mic Position'])));
    const where = p < 0.2 ? 'at the center (brightest)' : p < 0.55 ? 'between center and edge' : 'near the edge (warmest)';
    lbl.textContent = `Mic ${where} · ${v['Mic Distance'] < 15 ? 'right up close' : v['Mic Distance'] < 55 ? 'a little back' : 'well back'}${v['Mic Angle'] > 30 ? ' · angled' : ''}${v['Room Mic'] > 3 ? ` · room mic ${Math.round(v['Room Mic'])}%` : ''}`;
    cone.setAttribute('aria-valuetext', lbl.textContent);
  };
  const knobsOut = () => ({ ...(g.knobs || {}), ...v });
  const setPos = (p, final) => {
    v['Mic Position'] = Math.max(0, Math.min(100, Math.round(p)));
    paint();
    on && on({ knobs: knobsOut() }, final);
  };
  cone.addEventListener('pointerdown', (e) => {
    if (disabled || e.button !== 0) return;
    cone.setPointerCapture(e.pointerId);
    const at = (ev) => {
      const r = cone.getBoundingClientRect();
      const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
      return (Math.min(1, Math.hypot(dx, dy) / (r.width * 0.44)) * 100);
    };
    setPos(at(e), false);
    const move = (ev) => setPos(at(ev), false);
    const up = (ev) => {
      cone.removeEventListener('pointermove', move);
      cone.removeEventListener('pointerup', up);
      cone.removeEventListener('pointercancel', up);
      setPos(v['Mic Position'], true);
    };
    cone.addEventListener('pointermove', move);
    cone.addEventListener('pointerup', up);
    cone.addEventListener('pointercancel', up);
    e.preventDefault();
  });
  cone.addEventListener('keydown', (e) => {
    if (disabled) return;
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 4 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -4 : 0;
    if (!d) return;
    e.preventDefault();
    setPos(v['Mic Position'] + d * (e.shiftKey ? 0.25 : 1), true);
  });
  const types = h('div.mic-types', { role: 'radiogroup', 'aria-label': 'Which mic' });
  for (const [id, label, hint] of MICS) {
    const ok = family && Object.keys(family.keys).some((k) => k.startsWith(`${id}|`));
    const b = h('button.mic-type', { type: 'button', role: 'radio', 'aria-checked': String(id === mic), title: hint, disabled: disabled || !ok ? true : null }, h('span.mic-ico', { 'aria-hidden': 'true', 'data-mic': id }), h('b', { text: label }));
    b.onclick = () => {
      if (!family) return;
      const pos = m ? m[3] : 'Cone';
      const key = family.keys[`${id}|${pos}`] || family.keys[`${id}|Cone`] || Object.values(family.keys).find((k) => k.includes(`_${id}_`));
      if (key) on && on({ key, knobs: knobsOut() }, true);
    };
    types.append(b);
  }
  const knobs = h('div.mic-knobs');
  for (const [name, min, max] of MIC_KNOBS.slice(1)) {
    const kn = rotaryKnob({
      name: name.replace('Mic ', ''),
      min,
      max,
      value: v[name],
      def: micDefaults(g.key)[name],
      gel: '#b9a6ff',
      fmt: (x) => `${Math.round(x)}`,
      onInput: (x) => ((v[name] = x), paint(), on && on({ knobs: knobsOut() }, false)),
      onChange: (x) => ((v[name] = x), paint(), on && on({ knobs: knobsOut() }, true)),
    });
    kn.disabled = disabled;
    knobs.append(h('div.gb-knob', { title: `${name}: ${knobHelp(name)}` }, kn));
  }
  box.classList.toggle('disabled', !!disabled);
  box.append(h('div.mic-stage', null, cone, h('div.mic-side', null, h('h4', { text: 'The mic' }), types, knobs)), lbl);
  if (disabled && reason) box.append(h('p.gb-reason', { text: reason }));
  paint();
  return box;
}

export { esc };
