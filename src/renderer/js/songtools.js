/**
 * 4.74: what the Tab and Waveform views share: one tool row (groups with a hairline between, each button an icon and a
 * short word, clearly on or off) and "More room", which puts the right panel away, remembered for each view.
 */
import { h, icon } from './ui.js';

export const toolRow = (label) => h('div.sv-tools', { role: 'toolbar', 'aria-label': label });
export const group = (...kids) => h('div.sv-group', null, ...kids);

/** A button in a tool row. level 1 words go first when the row is narrow, level 3 last. */
export function tool({ ico, text = '', title, level = 1, onClick, pressed }) {
  const b = h('button.sv-tool', { type: 'button', title, 'aria-label': text || title, html: `${ico ? icon(ico) : ''}${text ? `<span class="sv-w${ico ? level : 0}">${text}</span>` : ''}` });
  if (pressed !== undefined) setOn(b, pressed);
  if (onClick) b.addEventListener('click', onClick);
  return b;
}
export function setOn(b, on) {
  b.setAttribute('aria-pressed', String(!!on));
}
export function setText(b, text) {
  const s = b.querySelector('span');
  if (s && s.textContent !== text) s.textContent = text;
}

/** One choice of a few. The returned element has set(id). */
export function segment(label, items, onPick) {
  const box = h('div.sv-seg', { role: 'group', 'aria-label': label });
  const btns = items.map((it) => {
    const b = tool({ ...it, onClick: () => onPick(it.id) });
    b.dataset.id = it.id;
    box.append(b);
    return b;
  });
  box.set = (id) => btns.forEach((b) => setOn(b, b.dataset.id === id));
  return box;
}

// ------------------------------------------------------------- more room --
const KEY = 'stagehand.moreRoom';
const wide = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
})();
let view = 'wave';
let back = null;
const buttons = new Set();

function paint() {
  const root = document.getElementById('stage');
  if (!root) return;
  const on = !!wide[view];
  root.classList.toggle('sv-wide', on);
  if (!back) {
    const center = root.querySelector('.np-center');
    if (center) {
      back = h('button.sv-bringback', { type: 'button', title: 'Show the panel again', html: `${icon('chevronLeft')}<span>Mix</span>` });
      back.onclick = () => room.set(false);
      center.append(back);
    }
  }
  for (const b of buttons) {
    setOn(b, on);
    b.title = on ? 'Show the panel again' : 'More room: put the panel on the right away';
  }
}

export const room = {
  get on() {
    return !!wide[view];
  },
  /** Which view is showing: 'tab' or 'wave'. */
  use(v) {
    view = v;
    paint();
  },
  set(on) {
    wide[view] = !!on;
    try {
      localStorage.setItem(KEY, JSON.stringify(wide));
    } catch (_) {}
    paint();
  },
  button(owner) {
    const b = tool({ ico: 'chevronRight', text: 'More room', title: 'More room: put the panel on the right away', level: 1, onClick: () => room.set(!wide[owner]), pressed: !!wide[owner] });
    buttons.add(b);
    return b;
  },
  forget(b) {
    buttons.delete(b);
  },
};
// U opens the tuner, which lives in the panel: bring the panel back for it
window.addEventListener('stagehand:tab-tuner', () => room.on && room.set(false));
