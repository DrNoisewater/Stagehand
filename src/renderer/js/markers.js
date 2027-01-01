/**
 * 4.74: your own markers in a song ("the hard bit"), seen in the Tab and Waveform views. K drops one where the song is.
 * Kept on this computer, per song.
 */
import { state } from './store.js';
import { h, showMenu, toast } from './ui.js';

const KEY = 'stagehand.markers';
const listeners = new Set();
let source = null; // { time(), songId() }

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};
let all = read();

function write(songId, list) {
  if (list.length) all[songId] = list.sort((a, b) => a.t - b.t);
  else delete all[songId];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch (_) {}
  for (const fn of listeners) fn();
}

export const markers = {
  list: (songId) => all[songId] || [],
  add(songId, t, name) {
    const m = { id: Math.random().toString(36).slice(2, 9), t: Math.round(t * 100) / 100, name };
    write(songId, [...markers.list(songId), m]);
    return m;
  },
  rename: (songId, id, name) => write(songId, markers.list(songId).map((m) => (m.id === id ? { ...m, name } : m))),
  remove: (songId, id) => write(songId, markers.list(songId).filter((m) => m.id !== id)),
  onChange: (fn) => listeners.add(fn),
  bind: (s) => (source = s),
};

/** A small box to name one. Resolves with the name, or null if you changed your mind. */
export function askName(value, x, y) {
  document.querySelector('.sv-namebox')?.remove();
  return new Promise((done) => {
    const input = h('input.input.small', { type: 'text', value, maxlength: '40', 'aria-label': 'Marker name' });
    const ok = h('button.btn.small.primary', { type: 'button', text: 'Save' });
    const box = h('form.sv-namebox', null, h('b', { text: 'Name this spot' }), h('div', null, input, ok));
    let over = false;
    const end = (v) => {
      if (over) return;
      over = true;
      box.remove();
      window.removeEventListener('pointerdown', away, true);
      done(v);
    };
    const away = (e) => !box.contains(e.target) && end(null);
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      end(input.value.trim() || value);
    });
    ok.type = 'submit';
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      end(null);
    });
    document.body.append(box);
    const w = box.offsetWidth;
    box.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, (x ?? window.innerWidth / 2) - w / 2))}px`;
    box.style.top = `${Math.max(8, Math.min(window.innerHeight - box.offsetHeight - 8, y ?? 150))}px`;
    window.addEventListener('pointerdown', away, true);
    input.focus();
    input.select();
  });
}

/** Drop a marker where the song is now. */
export async function dropMarker(x, y) {
  const songId = source && source.songId();
  if (!songId) return;
  const t = source.time();
  const name = await askName(`Marker ${markers.list(songId).length + 1}`, x, y);
  if (name === null || source.songId() !== songId) return;
  markers.add(songId, t, name);
  toast({ title: `${name} is marked`, message: 'Click it to go there. Right-click to rename or delete.', kind: 'ok', timeout: 2500 });
}

export function markerMenu(songId, m, x, y, seek) {
  showMenu(x, y, [
    { heading: true, label: m.name },
    { label: 'Go there', icon: 'flag', onClick: () => seek(m.t) },
    {
      label: 'Rename',
      icon: 'edit',
      onClick: async () => {
        const name = await askName(m.name, x, y);
        if (name !== null) markers.rename(songId, m.id, name);
      },
    },
    { label: 'Delete', icon: 'trash', onClick: () => markers.remove(songId, m.id) },
  ]);
}

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'k') return;
  if (state.page !== 'now' || document.getElementById('app').classList.contains('under-highway')) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  if (document.querySelector('.modal')) return;
  e.preventDefault();
  dropMarker();
});
