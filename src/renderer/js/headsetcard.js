/**
 * Your headset, in one small card: is it on your head, where the music plays, and the one thing to press.
 * It opens from the VR button on the highway and from the Quest chip at the top of every page (which shows only
 * while a headset is connected). Settings › Quest headset has the rest.
 */
import { api } from './api.js';
import { h, icon } from './ui.js';
import { headSound, soundChoice } from './headsound.js';

export const GOGGLES =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5c0-1.4 1.1-2.5 2.5-2.5h13c1.4 0 2.5 1.1 2.5 2.5v6c0 1.4-1.1 2.5-2.5 2.5h-3.2l-1.9-2.4a1.8 1.8 0 0 0-2.8 0L8.7 17H5.5A2.5 2.5 0 0 1 3 14.5z"/><circle cx="8" cy="11" r="1.6"/><circle cx="16" cy="11" r="1.6"/></svg>';

/** How the headset stands: 'worn' (on your head), 'on' (connected, lying about), 'away' (known, not here) or 'none'. */
export function standing(st) {
  const d = (st && st.on && st.devices) || [];
  if (d.some((x) => x.worn)) return 'worn';
  if (d.some((x) => x.online)) return 'on';
  return d.length ? 'away' : 'none';
}
const SAYS = {
  worn: ['It’s on your head', 'What you press there happens here, and the other way round.'],
  on: ['Connected', 'Put it on and the song is all around you.'],
  away: ['Asleep or away', 'Open Stagehand on it and it finds its way back.'],
  none: ['No headset yet', 'One cable, one time. After that it’s all Wi-Fi.'],
};

let now = null; // the last status heard
const watchers = new Set();
const hear = (st) => {
  now = st || now;
  for (const f of [...watchers]) f(now);
};
try {
  api.on('companion:status', hear);
  if (api.companion && api.companion.status) Promise.resolve(api.companion.status()).then(hear).catch(() => {});
} catch (_) {} // (no companion here)
/** f(status) now and whenever it changes. → stop() */
export function onHeadset(f) {
  watchers.add(f);
  if (now) f(now);
  return () => watchers.delete(f);
}
export const headsetNow = () => now;

let card = null;
let shut = () => {};
/** Opens the card under `at` (or closes it when it's open there). connect(): what its button does with no headset. */
export function headsetCard(at, connect) {
  const was = card && card.at === at;
  shut();
  if (was) return;
  const title = h('div.hsc-title');
  const sub = h('div.hsc-sub');
  const go = h('button.btn.small.primary', { type: 'button' });
  const more = h('button.btn.small.ghost', { type: 'button', text: 'Settings' });
  const el = h('div.hsc', { role: 'dialog', 'aria-label': 'Your headset', tabindex: '-1' },
    h('div.hsc-head', null, h('span.hsc-face', { html: GOGGLES }), h('div', null, title, sub)),
    h('div.hsc-k', { text: 'The music' }),
    soundChoice(h),
    h('div.hsc-foot', null, go, h('span.grow'), more));
  more.onclick = () => (shut(), import('./dialogs.js').then((m) => m.settings('quest')).catch(() => {}));
  go.onclick = () => (shut(), connect());
  const paint = (st) => {
    const is = standing(st);
    el.dataset.is = is;
    [title.textContent, sub.textContent] = SAYS[is];
    // the app is in VR by itself; the headset's browser needs its Enter VR pressed, which it shows when asked
    const page = is === 'on' && !(st.devices || []).some((d) => d.online && d.isApp);
    go.hidden = is === 'worn' || (is === 'on' && !page);
    go.textContent = is === 'on' ? 'Enter VR' : is === 'away' ? 'Connect it' : 'Set it up';
  };
  document.body.append(el);
  const off = onHeadset(paint);
  if (!now) paint(null);
  const place = () => {
    const r = at.getBoundingClientRect();
    const w = el.offsetWidth;
    el.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.right - w)))}px`;
    el.style.top = `${Math.round(Math.min(innerHeight - el.offsetHeight - 8, r.bottom + 8))}px`;
  };
  place();
  el.focus({ preventScroll: true });
  const outside = (e) => !el.contains(e.target) && !at.contains(e.target) && shut();
  const esc = (e) => e.key === 'Escape' && (e.stopPropagation(), e.preventDefault(), shut());
  document.addEventListener('mousedown', outside, true);
  document.addEventListener('keydown', esc, true);
  window.addEventListener('resize', place);
  at.classList.add('open');
  card = { at };
  shut = () => {
    shut = () => {};
    card = null;
    off();
    el.remove();
    at.classList.remove('open');
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', esc, true);
    window.removeEventListener('resize', place);
  };
}

/** The chip at the top of every page, beside the guitar's: only there while a headset is. */
export function headsetChip() {
  const note = h('span.hchip-note', { html: icon('music'), title: 'The music is in the headset' });
  const chip = h('button.hchip', { type: 'button', hidden: true, 'aria-haspopup': 'dialog' }, h('span.hchip-pic', { html: GOGGLES }), h('span', { text: 'Quest' }), note);
  chip.onclick = () => headsetCard(chip, () => import('./vrbutton.js').then((m) => m.enterVr()));
  const paint = () => {
    const is = standing(now);
    chip.hidden = is !== 'worn' && is !== 'on';
    chip.dataset.is = is;
    note.hidden = !headSound.on;
    chip.title = is === 'worn' ? 'Your headset is on your head' : 'Your headset is connected';
  };
  onHeadset(paint);
  headSound.addEventListener('change', paint);
  paint();
  return chip;
}
