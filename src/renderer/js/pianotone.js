/**
 * 4.61: the piano's quick dials: how loud it is, its low notes and its high notes, like the ones on a digital piano.
 * They sit over the piano part (playing or watching) and in the Piano tab, and change the sound at once, notes
 * already ringing too. Drag up or right for more, roll the wheel, or use the arrow keys; double-click puts one back.
 */
import { h } from './ui.js';
import { pianoSound } from './pianosound.js';
import { knobDrag } from './knobdrag.js';

const DIALS = [
  { id: 'vol', name: 'Piano', tip: 'How loud the piano is', min: 0, max: 1, rest: 0.8, get: () => (pianoSound.muted ? 0 : pianoSound.volume), set: (v) => pianoSound.setVolume(v), say: (v) => (v < 0.005 ? 'Off' : `${Math.round(v * 100)}%`) },
  { id: 'lows', name: 'Lows', tip: 'The low notes: more or less of them', min: -1, max: 1, rest: 0, get: () => pianoSound.lows, set: (v) => pianoSound.setTone({ lows: v }), say: (v) => signed(v) },
  { id: 'highs', name: 'Highs', tip: 'The high notes: more or less of them', min: -1, max: 1, rest: 0, get: () => pianoSound.highs, set: (v) => pianoSound.setTone({ highs: v }), say: (v) => signed(v) },
];
const signed = (v) => {
  const n = Math.round(v * 10);
  return n ? `${n > 0 ? '+' : '−'}${Math.abs(n)}` : '0';
};

/** The dials. Returns { el, paint(idle) }: idle says why they don't change anything right now ('' when they do). */
export function pianoDials({ big = false } = {}) {
  const el = h('div.ptone', { role: 'group', 'aria-label': 'Piano sound' });
  if (big) el.classList.add('big');
  const rows = DIALS.map((d) => {
    const val = h('b.ptone-val');
    const face = h('span.ptone-face', null, val);
    const b = h('button.ptone-dial', { type: 'button', role: 'slider', 'aria-label': d.name, 'aria-valuemin': String(d.min), 'aria-valuemax': String(d.max), 'data-id': d.id }, face, h('span.ptone-name', { text: d.name }));
    const put = (v) => {
      const mid = (d.max + d.min) / 2;
      v = Math.max(d.min, Math.min(d.max, v));
      if (d.min < 0 && Math.abs(v - mid) < 0.02) v = mid;
      d.set(Math.round(v * 200) / 200);
    };
    let from = 0;
    knobDrag(b, {
      start: () => void (from = d.get()),
      move: (px) => {
        from = Math.max(d.min, Math.min(d.max, from + (px / 160) * (d.max - d.min)));
        put(from);
      },
      end: () => {},
    });
    b.addEventListener('wheel', (e) => {
      e.preventDefault();
      e.stopPropagation();
      put(d.get() - Math.sign(e.deltaY) * (d.max - d.min) * 0.05);
    }, { passive: false });
    b.ondblclick = () => put(d.rest);
    b.onkeydown = (e) => {
      const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation(); // (the arrows also move the song)
      put(d.get() + step * (d.max - d.min) * 0.05);
    };
    el.append(b);
    return { d, b, val };
  });
  const paint = (idle = el.dataset.idle || '') => {
    el.dataset.idle = idle;
    for (const { d, b, val } of rows) {
      const v = d.get();
      const at = (v - d.min) / (d.max - d.min);
      const rest = d.min < 0 ? 0.5 : 0;
      b.style.setProperty('--a', `${Math.min(at, rest) * 270}deg`);
      b.style.setProperty('--b', `${Math.max(at, rest) * 270}deg`);
      b.style.setProperty('--n', `${at * 270 - 135}deg`);
      b.classList.toggle('off', d.id === 'vol' && v < 0.005);
      val.textContent = d.say(v);
      b.setAttribute('aria-valuenow', String(Math.round(v * 100) / 100));
      b.title = idle || `${d.tip}. Drag, or roll the wheel. Double-click puts it back.`;
    }
  };
  const onChange = () => {
    if (el.isConnected || !el.__seen) paint();
    if (el.isConnected) el.__seen = true;
    else if (el.__seen && big) pianoSound.removeEventListener('change', onChange); // (the Piano tab draws new ones each time)
  };
  pianoSound.addEventListener('change', onChange);
  paint('');
  return { el, paint };
}
