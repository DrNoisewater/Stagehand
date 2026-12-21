/**
 * 4.48: Enter VR on the highway, next to Sing & play, Karaoke, Piano and Watch.
 * Connected headset: it shows a big Enter VR on the song (the headset needs that one tap: a page
 * can't start VR by itself). No headset yet: the Quest companion switches on and a window shows
 * the address and code in big letters; the moment the headset connects, the window closes and
 * the headset gets its Enter VR.
 */
import { api } from './api.js';
import { h, icon, modal, showMenu, toast } from './ui.js';
import { headSound } from './headsound.js';

const GOGGLES =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5c0-1.4 1.1-2.5 2.5-2.5h13c1.4 0 2.5 1.1 2.5 2.5v6c0 1.4-1.1 2.5-2.5 2.5h-3.2l-1.9-2.4a1.8 1.8 0 0 0-2.8 0L8.7 17H5.5A2.5 2.5 0 0 1 3 14.5z"/><circle cx="8" cy="11" r="1.6"/><circle cx="16" cy="11" r="1.6"/></svg>';

const online = (st) => !!(st && st.on && (st.devices || []).some((d) => d.online));
const openSettings = () => import('./dialogs.js').then((m) => m.settings('quest')).catch(() => {});

async function ask() {
  const n = await api.companion.askVr().catch(() => 0);
  toast({ title: 'Put on your headset', message: n ? 'Tap the big Enter VR there and the song is all around you.' : 'The headset isn’t answering. Open the Stagehand page in its browser again.' });
}

/** The window for a headset that isn't connected: the address and code, big, and it waits for the headset. */
function connect(st) {
  const url = st.url || (st.port ? `https://<this PC>:${st.port}` : '');
  const addr = h('div.vrc-addr', { text: url || 'Starting…' });
  const code = h('div.vrc-code', { text: st.code || '····' });
  const wait = h('div.vrc-wait', null, h('span.vrc-dot'), h('span', { text: 'Waiting for your headset…' }));
  const body = h(
    'div.vrc',
    null,
    h('div.vrc-step', null, h('span.vrc-n', { text: '1' }), h('div', null, h('div.vrc-k', { text: 'In the Quest, open the Browser and go to' }), addr)),
    h('div.vrc-step', null, h('span.vrc-n', { text: '2' }), h('div', null, h('div.vrc-k', { text: 'First time only: “not private”? Tap Advanced, then Proceed' }))),
    h('div.vrc-step', null, h('span.vrc-n', { text: '3' }), h('div', null, h('div.vrc-k', { text: 'Type this code in the headset' }), code)),
    wait
  );
  const help = h('button.btn.ghost', { type: 'button', text: 'It won’t connect' });
  const m = modal({ title: 'Connect your Quest', body, footer: [help], onClose: () => off && off() });
  help.onclick = () => (m.close(), openSettings());
  // the address and code come once the companion has started; the headset joining closes the window
  const off = api.on('companion:status', (s) => {
    if (!s) return;
    if (s.url) addr.textContent = s.url;
    if (s.code) code.textContent = s.code;
    if (online(s)) {
      m.close();
      ask();
    }
  });
  // (the status event may carry fewer details than status(): look once more for the address)
  setTimeout(async () => {
    const s = await api.companion.status().catch(() => null);
    if (s && s.url) addr.textContent = s.url;
    if (s && s.code) code.textContent = s.code;
  }, 900);
}

async function go(btn) {
  if (!api.companion) return;
  btn.disabled = true;
  try {
    let st = await api.companion.status().catch(() => null);
    if (st && !st.on) st = await api.companion.setOn(true).catch(() => st);
    if (!st) return toast({ title: 'VR isn’t available', message: 'The Quest companion couldn’t start. Look in Settings › Quest headset.' });
    if (st.error) {
      toast({ title: 'The Quest companion couldn’t start', message: st.error });
      return openSettings();
    }
    if (online(st)) return ask();
    connect(st);
  } finally {
    btn.disabled = false;
  }
}

/** The highway's Enter VR chip; glows when a headset is connected. */
export function vrChip() {
  const btn = h('button.hw-chip.hw-vr', { type: 'button', title: 'Play this in your Quest headset', html: `${GOGGLES}<span>Enter VR</span>` });
  btn.onclick = () => go(btn);
  // 4.58: the arrow beside it: does the song play out of the computer or the headset
  const more = h('button.hw-chip.hw-more', { type: 'button', title: 'Where the music plays', 'aria-label': 'Where the music plays', 'aria-haspopup': 'menu', html: icon('chevron') });
  more.onclick = () => {
    const r = more.parentElement.getBoundingClientRect();
    const pick = (to, label, sub, ic) => ({ label, sub, icon: ic, hint: () => (headSound.want === (to === 'headset') ? '✓' : ''), keep: true, onClick: () => headSound.set(to) });
    showMenu(r.left, r.bottom + 6, [
      { heading: true, label: 'Play the music through' },
      pick('pc', 'This computer', 'Your speakers or headphones here', 'volume'),
      pick('headset', 'The headset', headSound.want && !headSound.on ? 'As soon as you’ve tapped Enter VR there' : 'Its own speakers; your guitar stays here', 'eye'),
    ]);
  };
  const mark = (st) => btn.classList.toggle('live', online(st));
  try {
    api.on('companion:status', mark);
    Promise.resolve(api.companion.status()).then(mark).catch(() => {});
  } catch (_) {} // (no companion here: the button still asks when pressed)
  return h('div.hw-split', null, btn, more);
}
