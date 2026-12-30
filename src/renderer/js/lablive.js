/**
 * 4.20: The Lab's footswitches and Boing's lever, played live.
 *
 * Each press goes straight to the sound engine (rig.live), never into the tone, so it is instant
 * and never saved. What's on stays on until you click it off, the pedal leaves the tone or the guitar
 * is disconnected (rig.js).
 */
import { rig } from './rig.js';
import { LAB_BITS, LAB_KINDS } from './gearspec.js';

/** Press (on = true) or let go of a pedal's footswitch. The thirty that followed have several
 * each: `bit` is which (their order in the pedal's list). */
export function labPress(key, on, bit = 0) {
  if (key in LAB_KINDS) {
    const n = LAB_KINDS[key], now = rig.labWords[n] | 0, b = 1 << bit;
    rig.labWord(n, on ? now | b : now & ~b);
    return;
  }
  const b = 1 << (LAB_BITS[key] || 0);
  if (!LAB_BITS[key]) return;
  const now = rig.lab.labHold;
  const next = on ? now | b : now & ~b;
  if (next !== now) rig.live('labHold', next);
}

/** 4.36: switches whose light is lit when the switch is out (the Junction: a path plays until its
 * footswitch mutes it). */
const LIT_WHEN_OUT = new Set(['Util_Junction']);
export function labLit(key, bit = 0) {
  return LIT_WHEN_OUT.has(key) ? !labHeld(key, bit) : labHeld(key, bit);
}

export function labHeld(key, bit = 0) {
  if (key in LAB_KINDS) return !!((rig.labWords[LAB_KINDS[key]] | 0) & (1 << bit));
  return !!LAB_BITS[key] && !!(rig.lab.labHold & (1 << LAB_BITS[key]));
}

/** A lever, 0 (rest) to 1 (pulled all the way): Boing's Bend, or one of the thirty's (Maui's Drag). */
export function labLever(v, key = 'Pedal_Boing') {
  v = Math.max(0, Math.min(1, Number(v) || 0));
  if (key in LAB_KINDS) rig.labVal(LAB_KINDS[key], v);
  else rig.live('labLever', v);
}

export function labLeverAt(key = 'Pedal_Boing') {
  return key in LAB_KINDS ? rig.labLevers[LAB_KINDS[key]] || 0 : rig.lab.labLever;
}

// buttons being pressed right now (a Tap): only these let go when the window loses focus
const pressed = new Set();

export function labReleaseAll() {
  for (const k of [...pressed]) {
    const [key, bit] = k.split('|');
    labPress(key, false, Number(bit));
  }
  pressed.clear();
  rig.labLetGo();
}

if (typeof window !== 'undefined') {
  window.addEventListener('blur', labReleaseAll);
  document.addEventListener('visibilitychange', () => document.hidden && labReleaseAll());
}

/**
 * Makes `el` one of a pedal's footswitches. Every one clicks on and clicks off: nobody has a foot on
 * the mouse, and both hands are on the guitar (4.71; you could choose to hold them down before). A
 * 'tap' is the exception, as it is a single moment (the tempo, Clear, Answer): it acts on the press.
 * Space and Enter work too. Returns a function that takes it all off again.
 */
export function holdable(el, key, bit = 0, type = 'hold') {
  if (type !== 'tap') return latchable(el, key, bit);
  let down = false;
  const id = `${key}|${bit}`;
  const set = (on) => {
    if (down === on) return;
    down = on;
    if (on) pressed.add(id);
    else pressed.delete(id);
    labPress(key, on, bit);
  };
  const press = () => set(true);
  const up = () => set(false);
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || el.disabled) return;
    e.preventDefault();
    try {
      el.setPointerCapture(e.pointerId);
    } catch (_) {}
    el.focus({ preventScroll: true });
    press();
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) el.addEventListener(ev, up);
  el.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      press();
    }
  });
  el.addEventListener('keyup', (e) => (e.key === ' ' || e.key === 'Enter') && up());
  const paint = () => {
    const on = labHeld(key, bit);
    if (!on) down = false; // let go elsewhere (focus lost, tone changed)
    el.classList.toggle('held', on);
    el.setAttribute('aria-pressed', String(on));
  };
  rig.addEventListener('lab', paint);
  paint();
  return () => (set(false), rig.removeEventListener('lab', paint));
}

/** On with a click, off with the next (Space and Enter too), lit while it's on. */
export function latchable(el, key, bit = 0) {
  const flip = () => !el.disabled && labPress(key, !labHeld(key, bit), bit);
  const press = (e) => e.button === 0 && flip(); // on the way down, like a real one
  const click = (e) => (e.preventDefault(), e.detail === 0 && flip()); // Space and Enter
  el.addEventListener('pointerdown', press);
  el.addEventListener('click', click);
  const paint = () => {
    const on = labLit(key, bit);
    el.classList.toggle('held', on);
    el.classList.toggle('latched', on);
    el.setAttribute('aria-pressed', String(on));
  };
  rig.addEventListener('lab', paint);
  paint();
  return () => (el.removeEventListener('pointerdown', press), el.removeEventListener('click', click), rig.removeEventListener('lab', paint));
}
