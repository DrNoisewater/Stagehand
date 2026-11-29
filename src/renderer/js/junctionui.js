/**
 * 4.36: the Junction on screen: the small "Main · A · B · C" chip that puts a piece of gear on one
 * of the Junction's paths (see junction.js). Looks like the Loop switcher's chip.
 */
import { h } from './ui.js';

const CHOICES = [['', 'Main', 'On the main line, in order'], ['A', 'A', 'On path A of the Junction'], ['B', 'B', 'On path B of the Junction'], ['C', 'C', 'On path C of the Junction']];

/** Main / A / B / C for one piece of gear. value: '', 'A', 'B' or 'C'. onPick(value) makes the edit. */
export function pathChip({ value = '', name = 'this', onPick }) {
  const seg = h('div.seg.loop-chip.path-chip', { role: 'radiogroup', 'aria-label': `Which Junction path ${name} is on` });
  for (const [v, text, tip] of CHOICES) {
    const on = (value || '') === v;
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), 'aria-pressed': String(on), 'data-path': v || 'main', text, title: tip });
    b.onclick = () => {
      if (on) return;
      onPick(v);
    };
    seg.append(b);
  }
  return h('div.loop-bar.path-bar', null, h('span.loop-lbl', { text: 'Path' }), seg);
}
