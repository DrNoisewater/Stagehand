/**
 * Riff catcher (4.41): the top of the Jam page. One big button: press it and
 * play. It waits for your first note, shows what it hears as you go, stops by
 * itself when you stop playing (unless you turn that off), trims the quiet
 * ends and charts the riff (riffs.js). Your newest riffs sit right under it.
 */
import { on } from './store.js';
import { h, icon, esc } from './ui.js';
import { rig } from './rig.js';
import { drums } from './drums.js';
import * as riffs from './riffs.js';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const hue = (midi) => Math.round(((midi % 12) / 12) * 360);

export function riffCatcher({ onToggle }) {
  const go = h('button.rc-go', { type: 'button', 'aria-label': 'Record a riff (R)', title: 'Record a riff (R)' });
  const say = h('h2.rc-say');
  const sub = h('p.rc-sub');
  const wave = h('canvas.rc-wave', { 'aria-hidden': 'true' });
  const notes = h('div.rc-notes', { 'aria-label': 'Notes heard' });
  const auto = h('input', { type: 'checkbox' });
  auto.onchange = () => riffs.setAutoStop(auto.checked);
  const autoLbl = h('label.check.rc-auto', { title: 'When you stop playing for a few seconds, the riff ends and I chart it' }, auto, h('span', { text: 'Stop when I stop playing' }));
  const groove = h('button.rc-chip', { type: 'button', title: 'Play your riff over the drums, or in free time' });
  groove.onclick = () => (drums.on ? drums.stop() : drums.start());
  const opts = h('div.rc-opts', null, groove, autoLbl);
  const info = h('div.rc-info', null, h('div.rc-eyebrow', { html: `${icon('record')}<span>Riff catcher</span>` }), say, sub, wave, notes, opts);
  const stage = h('div.rc-stage', null, go, info);
  const shelf = h('div.rc-shelf', null, h('h3.rc-shelf-title', { text: 'My riffs' }), riffs.riffList({ limit: 3, empty: 'Your riffs land here. Press the red button and play something.' }));
  const el = h('section.rc', { 'aria-label': 'Riff catcher' }, stage, shelf);
  go.onclick = () => onToggle();

  let was = null;
  let lastNote = null;
  const render = () => {
    const rec = riffs.recording();
    const st = riffs.recState();
    el.classList.toggle('on', rec);
    el.classList.toggle('heard', !!(st && st.heard));
    el.classList.toggle('ending', !!(st && st.stopIn != null));
    go.setAttribute('aria-pressed', String(rec));
    auto.checked = riffs.autoStop();
    groove.innerHTML = `${icon('drum')}<span>${drums.on ? `Over drums · ${drums.bpm} BPM` : 'Free time'}</span>`;
    groove.setAttribute('aria-pressed', String(!!drums.on));
    groove.disabled = rec; // the groove is set when you press Record
    if (rec !== was) {
      was = rec;
      lastNote = null;
      notes.replaceChildren();
      go.innerHTML = rec ? `${icon('stop')}<span class="rc-time"></span>` : `${icon('record')}<span>Record</span>`;
      go.title = rec ? 'Stop and chart it (R)' : 'Record a riff (R)';
    }
    if (!rec) {
      say.textContent = rig.on ? 'Play a riff. I’ll write it down.' : 'Plug in to record a riff';
      sub.textContent = riffs.autoStop() ? 'One press, then play. Stop playing and I chart it. Or press R.' : 'One press, then play. Press again when you’re done. Or press R.';
      return;
    }
    go.querySelector('.rc-time').textContent = fmt(riffs.recSeconds());
    go.style.setProperty('--lv', String(riffs.recLevel()));
    if (!st || !st.heard) {
      say.textContent = 'Listening…';
      sub.textContent = drums.on ? 'Play when you’re ready. I keep you on the beat.' : 'Play when you’re ready. I start from your first note.';
    } else if (st.stopIn != null) {
      say.textContent = `Done? Charting in ${Math.ceil(st.stopIn)}…`;
      sub.textContent = 'Keep playing to keep going, or press the button to finish now.';
    } else {
      say.textContent = 'Got it. Keep going';
      sub.textContent = riffs.autoStop() ? 'Stop playing when you’re done, I’ll take it from there.' : 'Press the button when you’re done.';
    }
    if (st) {
      drawWave(wave, st.wave);
      // new notes slide in on the right
      const from = st.notes.indexOf(lastNote) + 1;
      for (const n of st.notes.slice(from)) notes.append(h('span.rc-note', { style: { '--h': hue(n.midi) }, html: esc(n.note) }));
      while (notes.children.length > 16) notes.firstChild.remove();
      lastNote = st.notes[st.notes.length - 1] || lastNote;
    }
  };
  on('riff-rec', render);
  drums.addEventListener('change', render);
  rig.addEventListener('change', render);
  render();
  return el;
}

// the sound so far, newest on the right
function drawWave(cv, w) {
  const W = cv.clientWidth || 300;
  const H = cv.clientHeight || 34;
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr)) cv.width = Math.round(W * dpr);
  if (cv.height !== Math.round(H * dpr)) cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const step = 4;
  const n = Math.min(w.length, Math.floor(W / step));
  g.fillStyle = '#ff6b6b';
  for (let i = 0; i < n; i++) {
    const v = w[w.length - n + i];
    const bh = Math.max(1.5, v * (H - 2));
    g.globalAlpha = 0.35 + 0.65 * (i / n);
    g.fillRect(W - (n - i) * step, (H - bh) / 2, step - 1.5, bh);
  }
  g.globalAlpha = 1;
}
