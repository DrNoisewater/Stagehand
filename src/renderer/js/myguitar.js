/**
 * The guitar and the bass that stand at the start of your rig (4.72): pick the one that looks most like yours.
 * It is only a picture, kept for the whole app on this PC; it changes nothing you hear.
 *
 *   myInstrument('guitar' | 'bass')        the one you picked: { id, name, file, ar, jack }
 *   pickInstrument(kind, anchor, onPick)   the little rack of them, opened next to `anchor`
 *
 * The pictures: art/rig (tools/gear/rig-props/guitars.py; who made the models: art/rig/CREDITS.txt).
 * ar: how wide a picture is for its height; jack: where the cable goes in, as shares of its width and height.
 */
import { h, icon } from './ui.js';

const KEY = 'stagehand.myInstrument';
const G = (id, name, ar, x, y) => ({ id, name, file: `art/rig/${id}.avif`, ar, jack: [x, y] });
export const INSTRUMENTS = {
  guitar: [
    G('sunburst', 'Sunburst', 0.3307, 0.887, 0.887),
    G('black', 'Old faithful', 0.3092, 0.781, 0.854),
    G('red', 'Cherry red', 0.2966, 0.798, 0.870),
    G('walnut', 'Walnut', 0.3563, 0.677, 0.874),
    G('hollow', 'Big band', 0.3494, 0.878, 0.884),
    G('cream', 'Butter', 0.2908, 0.696, 0.869),
    G('darkred', 'Dark cherry', 0.2923, 0.945, 0.867),
    G('green', 'Subtle', 0.2900, 0.877, 0.914),
    G('pointy', 'Sunday best', 0.3257, 0.958, 0.855),
    G('acoustic', 'Campfire', 0.3586, 0.821, 0.907),
  ],
  bass: [
    G('bass-white', 'Peace', 0.2857, 0.789, 0.896),
    G('bass-seafoam', 'Seafoam', 0.2857, 0.789, 0.896),
    G('bass-black', 'Midnight', 0.2857, 0.789, 0.896),
    G('bass-red', 'Cherry red', 0.2920, 0.894, 0.895),
    G('bass-blue', 'Deep blue', 0.2920, 0.894, 0.895),
  ],
};

const saved = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};
export function myInstrument(kind) {
  const list = INSTRUMENTS[kind === 'bass' ? 'bass' : 'guitar'];
  return list.find((x) => x.id === saved()[kind]) || list[0];
}

let open = null;
const shut = () => {
  if (!open) return;
  const { el, from, off } = open;
  open = null;
  off();
  el.remove();
  if (from.isConnected) from.setAttribute('aria-expanded', 'false');
};
export function pickInstrument(kind, anchor, onPick) {
  if (open) return shut();
  const now = myInstrument(kind).id;
  const row = h('div.mg-row', { role: 'radiogroup', 'aria-label': `Pick your ${kind}` });
  for (const it of INSTRUMENTS[kind]) {
    const b = h('button.mg-one', { type: 'button', role: 'radio', 'aria-checked': String(it.id === now) }, h('img', { src: it.file, alt: '', draggable: false, decoding: 'async' }), h('span', { text: it.name }));
    b.onclick = () => {
      try { localStorage.setItem(KEY, JSON.stringify({ ...saved(), [kind]: it.id })); } catch (_) { /* private mode */ }
      shut();
      onPick(it);
      if (anchor.isConnected) anchor.focus({ preventScroll: true });
    };
    row.append(b);
  }
  const no = h('button.mg-x', { type: 'button', 'aria-label': 'Close', html: icon('x') });
  no.onclick = shut;
  const el = h('div.mg-pop', { role: 'dialog', 'aria-label': `Your ${kind}` }, h('header', null, h('b', { text: `Which one’s yours?` }), h('span', { text: 'Just for looks. The playing’s still up to you.' }), no), row);
  document.body.append(el);
  // beside the guitar, always whole on the screen
  const a = anchor.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight;
  el.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, a.left - w - 10 > 12 ? a.left - w - 10 : a.right - w))}px`;
  el.style.top = `${Math.max(12, Math.min(innerHeight - hh - 12, a.top + a.height / 2 - hh / 2))}px`;
  const away = (e) => !el.contains(e.target) && !anchor.contains(e.target) && shut();
  const key = (e) => {
    if (e.key === 'Escape') return e.stopPropagation(), e.preventDefault(), shut(), anchor.isConnected && anchor.focus({ preventScroll: true });
    const list = [...row.children], i = list.indexOf(document.activeElement);
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d || i < 0) return;
    e.preventDefault();
    e.stopPropagation();
    list[(i + d + list.length) % list.length].focus();
  };
  document.addEventListener('pointerdown', away, true);
  document.addEventListener('keydown', key, true);
  anchor.setAttribute('aria-expanded', 'true');
  open = { el, from: anchor, off: () => (document.removeEventListener('pointerdown', away, true), document.removeEventListener('keydown', key, true)) };
  (row.querySelector('[aria-checked="true"]') || row.firstChild).focus({ preventScroll: true });
}
