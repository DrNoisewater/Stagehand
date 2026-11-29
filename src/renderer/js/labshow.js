/**
 * 4.36: lights a Lab pedal shows while you play, on its picture: Chop Shop's eight steps (the
 * pattern lit dimly, the step playing now bright) and Howlback's meter (how strong the feedback
 * is). The sound engine says what to show (rig.labShow); with nothing playing, Chop Shop shows the
 * pattern its knob is on.
 */
import { h } from './ui.js';
import { rig } from './rig.js';
import { LAB_KINDS } from './gearspec.js';

// Chop Shop's eight patterns, step 1 in the lowest bit (native/dsp/sh_lab5.h, CH_PAT)
export const CHOP_PATTERNS = [0xff, 0x55, 0x49, 0x77, 0xdd, 0x33, 0x59, 0x0f];

/** What each light shows: 0 off, 1 dim, 2 bright. */
export function lightsFor(key, show, knob = 0) {
  const out = new Array(8).fill(0);
  if (key === 'Pedal_ChopShop') {
    const pat = show > 0 ? Math.floor(show / 16) : CHOP_PATTERNS[Math.max(0, Math.min(7, Math.round(knob)))] || 0;
    const step = show > 0 ? (Math.round(show) % 16) - 1 : -1;
    for (let i = 0; i < 8; i++) out[i] = i === step ? 2 : (pat >> i) & 1 ? 1 : 0;
  } else if (key === 'Pedal_Howlback') {
    const lit = Math.round(Math.max(0, Math.min(1, show)) * 8 + 0.2); // bottom light first
    for (let i = 0; i < 8; i++) out[i] = i < lit ? 2 : 0;
  }
  return out;
}

/** The lights over the picture: { cells, dispose }. knob(): the Pattern knob's value, if any. */
export function labLights(key, { cells, w, h: hh }, knob = () => 0) {
  const els = cells.map(([x, y]) => h('span.gear-light', { 'aria-hidden': 'true', style: { left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${hh}%` } }));
  const n = LAB_KINDS[key];
  let raf = 0;
  let last = '';
  let seen = false, frames = 0;
  const paint = () => {
    raf = 0;
    if (els[0].isConnected) seen = true;
    else if (seen || ++frames > 600) return; // gone from the page (or never shown)
    const now = lightsFor(key, n ? rig.labShow(n) : 0, knob());
    const sig = now.join('');
    if (sig !== last) {
      last = sig;
      els.forEach((el, i) => {
        el.classList.toggle('dim', now[i] === 1);
        el.classList.toggle('lit', now[i] === 2);
      });
    }
    raf = requestAnimationFrame(paint);
  };
  paint();
  return { cells: els, dispose: () => raf && cancelAnimationFrame(raf) };
}
