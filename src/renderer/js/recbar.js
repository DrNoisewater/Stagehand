/**
 * The recording bar (4.42): while you record a take or a riff, a small bar floats at the top of the
 * screen, over the highway too: a red pulse, the time, how loud you're coming in (green, amber, red
 * if you clip), the last few seconds of your playing scrolling past, and Stop.
 * It takes its colours from your appearance (Settings › Look and screen).
 *
 *   const bar = recBar({ label: 'Riff', seconds: () => s, level: () => 0..1, onStop, key: 'R' });
 *   bar.close();
 */
import { h, icon } from './ui.js';

const SEGS = 14;
const HISTORY = 120; // level samples kept for the scrolling strip (about 5 s)
const THEME = ['--deck', '--deck-2', '--rule', '--ink', '--ink-2', '--ink-3', '--danger', '--ok', '--font'];

let open = null;

export function recBar({ label = 'Recording', seconds, level, onStop, key = '' }) {
  if (open) open.close();
  const meter = h('span.rcb-meter', { 'aria-hidden': 'true' }, ...Array.from({ length: SEGS }, () => h('i')));
  meter.querySelectorAll('i').forEach((el, i) => (el.className = i >= SEGS - 2 ? 'hot' : i >= SEGS - 5 ? 'warm' : ''));
  const time = h('b.rcb-time', { text: '0:00' });
  const strip = h('canvas.rcb-strip', { width: '240', height: '44', 'aria-hidden': 'true' });
  const stop = h('button.rcb-stop', { type: 'button', html: `<span class="rcb-sq"></span><span>Stop</span>${key ? `<kbd>${key}</kbd>` : ''}`, title: 'Stop recording' });
  stop.onclick = () => onStop && onStop();
  const root = h('div.rcb', { role: 'status', 'aria-label': `${label}: recording` }, h('span.rcb-dot'), h('span.rcb-label', { text: label }), time, meter, strip, stop);
  // the bar lives on top of everything (the highway too), so it borrows your appearance's colours from the app
  const app = document.getElementById('app');
  if (app) {
    const cs = getComputedStyle(app);
    for (const v of THEME) {
      const val = cs.getPropertyValue(v).trim();
      if (val) root.style.setProperty(v, val);
    }
  }
  document.body.append(root);

  const hist = [];
  const ctx = strip.getContext('2d');
  let raf = 0;
  let lastSample = 0;
  const tick = (now) => {
    const sec = Math.max(0, seconds ? seconds() : 0);
    const tt = `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
    if (time.textContent !== tt) time.textContent = tt;
    const lv = Math.max(0, Math.min(1, level ? level() : 0));
    const lit = Math.round(lv * SEGS);
    meter.querySelectorAll('i').forEach((el, i) => el.classList.toggle('on', i < lit));
    if (now - lastSample > 40) {
      lastSample = now;
      hist.push(lv);
      if (hist.length > HISTORY) hist.shift();
      const w = strip.width;
      const hh = strip.height;
      ctx.clearRect(0, 0, w, hh);
      const ink = getComputedStyle(root).getPropertyValue('--ink').trim() || '#eceef6';
      const dx = w / HISTORY;
      for (let i = 0; i < hist.length; i++) {
        const v = hist[hist.length - 1 - i];
        const a = Math.max(1, v * (hh / 2 - 2));
        ctx.fillStyle = v > 0.92 ? '#ff6b6b' : ink;
        ctx.globalAlpha = 0.25 + 0.75 * (1 - i / HISTORY);
        ctx.fillRect(w - (i + 1) * dx, hh / 2 - a, Math.max(1, dx - 0.6), a * 2);
      }
      ctx.globalAlpha = 1;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  const bar = {
    close() {
      cancelAnimationFrame(raf);
      root.remove();
      if (open === bar) open = null;
    },
  };
  open = bar;
  return bar;
}

/** How loud the newest piece of a recording is, 0..1 (for recordings that keep their chunks). */
export function chunkLevel(chunks) {
  const last = chunks && chunks[chunks.length - 1];
  if (!last || !last.length) return 0;
  let e = 0;
  for (let i = 0; i < last.length; i++) e += last[i] * last[i];
  const db = 20 * Math.log10(Math.sqrt(e / last.length) + 1e-9);
  return Math.max(0, Math.min(1, (db + 60) / 54));
}
