/** DOM helpers, icons, menus, modals and toasts. */

const ICONS = {
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  // 4.14: the note highway (two rails running away, lane marks between)
  highway: '<path d="M9.5 3 4 21M14.5 3 20 21M12 4.5v2.2M12 10.3v2.8M12 16.8V20"/>',
  // a piano keyboard: the case, the keys, three black keys
  piano: '<rect x="2.5" y="5" width="19" height="14" rx="1.5"/><path d="M7.25 19v-5M12 19v-5M16.75 19v-5M5.8 5v9h2.9V5M10.6 5v9h2.8V5M15.3 5v9h2.9V5"/>',
  // a snare drum and its two sticks
  drums: '<ellipse cx="12" cy="12.5" rx="8.5" ry="3"/><path d="M3.5 12.5v5c0 1.7 3.8 3 8.5 3s8.5-1.3 8.5-3v-5M8 15.2v4.8M16 15.2v4.8M4 3l7.5 7.5M20 3l-7.5 7.5"/>',
  // pan pipes
  wind: '<path d="M3.500 4.500h3.500v16h-3.500zM8 4.500h3.500v13h-3.500zM12.500 4.500h3.500v10.500h-3.500zM17 4.500h3.500v8h-3.500zM2.500 8.500h19"/>',
  // a sweet-potato ocarina: the round body, the mouthpiece and a few holes
  ocarina: '<path d="M2.5 13.5C3.5 9 8 6.5 13 6.5c5 0 9 2 8.5 5.2-.6 3.6-6 5.8-11 5.8-4.5 0-8-1.4-8-4z"/><path d="M9.5 7 8 3.5l3.5-.8 1.2 3.8"/><path d="M7 13h.01M11 11h.01M11.5 14.5h.01M15.5 10.5h.01M16.500 13.5h.01"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  play: '<path d="M7 4.8v14.4c0 .8.9 1.3 1.6.9l11.3-7.2c.6-.4.6-1.4 0-1.8L8.6 3.9C7.9 3.5 7 4 7 4.8z"/>',
  pause: '<rect x="6" y="4.5" width="4.2" height="15" rx="1.2"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2"/>',
  prev: '<path d="M18.5 5.3v13.4c0 .8-.9 1.2-1.5.8L8 13.2v5.3H5.5v-13H8v5.3l9-6.3c.6-.4 1.5 0 1.5.8z"/>',
  next: '<path d="M5.5 5.3v13.4c0 .8.9 1.2 1.5.8l9-6.3v5.3h2.5v-13H16v5.3L7 4.5c-.6-.4-1.5 0-1.5.8z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  star: '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20z"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  folderPlus: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5h5"/>',
  sliders: '<path d="M5 4v6M5 14v6M12 4v3M12 11v9M19 4v9M19 17v3"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="9" r="2"/><circle cx="19" cy="15" r="2"/>',
  more: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
  edit: '<path d="M15.5 5.5l3 3L8.8 18.2l-3.8.8.8-3.8z"/><path d="M13.5 7.5l3 3"/>',
  loop: '<path d="M17 4l3 3-3 3"/><path d="M4 12v-1a4 4 0 0 1 4-4h12"/><path d="M7 20l-3-3 3-3"/><path d="M20 12v1a4 4 0 0 1-4 4H4"/>',
  volume: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>',
  volumeOff: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  split: '<path d="M4 18V12M8 18V6M12 18v-9M16 18v-4M20 18V9"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6"/><path d="M4 4.5v4.1h4.1M12 8v4l2.5 2"/>',
  library: '<path d="M5 4.5v15M9.5 4.5v15M14 5l4.5 14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
  external: '<path d="M14 5h5v5M19 5l-8 8"/><path d="M17 14v4a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 5 18V8.5A1.5 1.5 0 0 1 6.5 7H10"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  pin: '<path d="M8.5 3h7l-1.2 6.6 3.9 3.9H5.8l3.9-3.9z"/><path d="M12 13.5V21"/>',
  alert: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  chevronRight: '<path d="M9 6l6 6-6 6"/>',
  chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
  chevronUp: '<path d="M6 15l6-6 6 6"/>',
  download: '<path d="M12 4.5v10M7.5 10.5l4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.5 3.5 5.3 3.5 8.5s-1.1 6-3.5 8.5c-2.4-2.5-3.5-5.3-3.5-8.5s1.1-6 3.5-8.5z"/>',
  pie: '<path d="M11 4.6A7.5 7.5 0 1 0 19.4 13H11z"/><path d="M14 3.6a7.5 7.5 0 0 1 6.4 6.4H14z"/>',
  amp: '<rect x="3.5" y="6.5" width="17" height="12.5" rx="2"/><path d="M3.5 10.5h17"/><circle cx="8.5" cy="15" r="1.8"/><circle cx="15.5" cy="15" r="1.8"/><path d="M8 6.5V4.5h8v2"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  sortUp: '<path d="M12 18V6M7 11l5-5 5 5"/>',
  sortDown: '<path d="M12 6v12M7 13l5 5 5-5"/>',
  zoomIn: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M8.5 11h5M11 8.5v5"/>',
  zoomOut: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M8.5 11h5"/>',
  fit: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9"/><path d="M19.5 4.5V9H15"/>',
  restore: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/>',
  sparkle: '<path d="M12 3.5l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  setlist: '<path d="M4 6h10M4 11h10M4 16h6"/><path d="M17 9v8.5"/><circle cx="15" cy="17.5" r="2"/><path d="M17 9l3-1"/>',
  tuning: '<path d="M6 3.5v17M10 3.5v17M14 3.5v17M18 3.5v17"/><circle cx="6" cy="8" r="1.6"/><circle cx="14" cy="14" r="1.6"/>',
  people: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M15.5 14.2A4.8 4.8 0 0 1 21 19"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10.5l5-3v9l-5-3z"/>',
  person: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5a7 7 0 0 1 14 0"/>',
  copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6.5A1.5 1.5 0 0 0 14.5 5h-8A1.5 1.5 0 0 0 5 6.5v8A1.5 1.5 0 0 0 6.5 16H8"/>',
  wand: '<path d="M5 19l10-10M14 6l1-2 1 2 2 1-2 1-1 2-1-2-2-1z"/>',
  // each one its own shape: a guitar, a bass's headstock, a chord box (rhythm), and you
  guitar: '<path fill="currentColor" stroke-width="1.2" d="M11.3 9.600c-1.2-.6-2.7-.2-3.3.9-.4.8-.9 1.2-1.9 1.5-2.6.7-4.3 2.6-4 5.1.3 2.7 2.2 4.6 4.9 4.9 2.5.3 4.4-1.4 5.1-4 .3-1 .7-1.5 1.5-1.9 1.1-.6 1.5-2.1.9-3.300l-1-.2-2-2z"/><path stroke-width="2.6" d="M12.2 11.8 19 5"/><path fill="currentColor" stroke-width="1.2" d="M18 3.800l2.3-2.2 2.1 2.1-2.2 2.300z"/>',
  bass: '<path fill="currentColor" stroke-width="1.2" d="M9 22v-9l-2-2.500v-8l6.5-1v9.500l-1 2v9z"/><path stroke-width="2.2" d="M7 3.800H3.500M7 7.900H3.500M13.6 3.300H18M13.6 7.400H18"/>',
  chords: '<path stroke-width="1.2" d="M4.5 5v15M9.5 5v15M14.5 5v15M19.5 5v15M4.5 10h15M4.5 15h15M4.5 20h15"/><path stroke-width="3" d="M4.5 4.500h15"/><g fill="currentColor" stroke="none"><circle cx="9.5" cy="12.5" r="2.1"/><circle cx="14.5" cy="12.5" r="2.1"/><circle cx="4.5" cy="17.5" r="2.1"/></g>',
  you: '<circle cx="12" cy="7" r="4" fill="currentColor"/><path fill="currentColor" d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.6 0 2.2-1.1 1.7-2.3-.6-1.5.3-2.9 1.9-2.900H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><g fill="currentColor" stroke="none"><circle cx="7.6" cy="12" r="1.5"/><circle cx="10" cy="7.7" r="1.5"/><circle cx="15" cy="7.7" r="1.5"/></g>',
  metronome: '<path d="M8.5 3h7L19 21H5z"/><path d="M12 16l5.5-9.500M6 16.500h12"/>',
  key: '<circle cx="7" cy="12" r="4"/><path d="M11 12h10.5M17 12v4.500M20.500 12v3.500"/>',
  gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.4"/><path stroke-width="3" d="M12 2.800v2.400M12 18.800v2.400M2.8 12h2.400M18.8 12h2.400M5.5 5.500l1.7 1.700M16.8 16.800l1.7 1.700M18.5 5.500l-1.7 1.700M7.2 16.800l-1.7 1.7"/>',
  neck: '<path d="M3 9h18v6H3z"/><path d="M8 9v6M12.5 9v6M16.5 9v6M20 9v6"/><circle cx="10.2" cy="12" r="1"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  tones: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="12" r="2"/>',
  record: '<circle cx="12" cy="12" r="6"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  drum: '<ellipse cx="12" cy="8" rx="8" ry="3"/><path d="M4 8v8c0 1.7 3.6 3 8 3s8-1.3 8-3V8M8 11v7M16 11v7"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  levels: '<path d="M5 20v-6M10 20V8M15 20v-9M20 20V4"/>',
  flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  wave: '<path d="M3 12h2l2-6 3 12 3-9 2 6 2-3h4"/>',
  ear: '<path d="M7 9a5 5 0 0 1 10 0c0 3-3 4-3 7a3 3 0 0 1-6 0"/><path d="M10 9a2 2 0 0 1 4 0"/>',
  undo: '<path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11H9"/>',
  redo: '<path d="M16 5l4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h5"/>',
  magnet: '<path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v7c0 4-2.5 7-6.5 7-3 0-4.6-1.6-6-4l-2-3.5a1.5 1.5 0 0 1 2.6-1.5L8 13"/>',
};

const FILLED = new Set(['play', 'pause', 'prev', 'next', 'more', 'record', 'stop']);

export function icon(name, cls = '') {
  const filled = FILLED.has(name) || cls.includes('fill');
  return `<svg class="i ${filled ? 'fill' : ''} ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Tiny element factory: h('div.cls', {attrs}, children...) */
export function h(tag, attrs, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style' && typeof v === 'object') {
        for (const [sk, sv] of Object.entries(v)) {
          if (sk.startsWith('--')) el.style.setProperty(sk, sv);
          else el.style[sk] = sv;
        }
      }
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function fmtDuration(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec - m * 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * 4.4: time left on a stem split, counting down between updates: "about 40 s left".
 * Empty when there's no estimate yet.
 */
export function stemsLeft(st) {
  if (!st || st.state !== 'running') return '';
  let left = st.etaAt ? (st.etaAt - Date.now()) / 1000 : st.eta;
  if (!Number.isFinite(left) || left == null) return '';
  if (left < 3) return (st.progress || 0) > 0.5 ? 'almost done' : '';
  if (left < 90) return `about ${Math.round(left)} s left`;
  return `about ${Math.round(left / 60)} min left`;
}

export function fmtBytes(n) {
  if (!n) return '0 MB';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

// 4.7: one date formatter kept (making one per date was slow in long lists: Collection gaps, Wanted)
let dateFmt = null;
let dateTimeFmt = null;
export function fmtDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return d.toLocaleDateString();
  dateFmt = dateFmt || new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  return dateFmt.format(d);
}

export function fmtDateTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return d.toLocaleString();
  dateTimeFmt = dateTimeFmt || new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return dateTimeFmt.format(d);
}

// ------------------------------------------------------------------ menus --
// 4.18: one menu that stays put. Side menus open beside their row when the mouse rests on it (or on a
// click, or →) and the menu they came from stays where it is; nothing is taken down and redrawn, so
// nothing flickers. A row with keep:true (a tick you switch on and off) leaves the menu open and only
// its ticks change.
let openMenu = null; // the first panel
let panels = []; // every open panel, the first one first
let hoverTimer = 0;

export function closeMenu() {
  clearTimeout(hoverTimer);
  if (!openMenu) return;
  for (const p of panels) p.remove();
  panels = [];
  openMenu = null;
  window.dispatchEvent(new Event('menu-close'));
}

/** Close the side menus deeper than this level (0 = only the first panel stays). */
function closeFrom(level) {
  while (panels.length > level + 1) {
    const p = panels.pop();
    p.remove();
    if (p.__owner) {
      p.__owner.classList.remove('hot');
      p.__owner.setAttribute('aria-expanded', 'false');
    }
  }
}

const val = (v) => (typeof v === 'function' ? v() : v);

function place(menu, x, y, { align = 'left', beside = null } = {}) {
  const r = menu.getBoundingClientRect();
  let left = align === 'right' ? x - r.width : x;
  let top = y;
  if (left + r.width > window.innerWidth - 8) left = beside ? beside.left - r.width - 2 : window.innerWidth - r.width - 8;
  if (top + r.height > window.innerHeight - 8) top = beside ? Math.max(8, window.innerHeight - r.height - 8) : Math.max(8, y - r.height);
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${top}px`;
}

function buildPanel(items, level) {
  const menu = h('div.menu', { role: 'menu', tabindex: '-1' });
  const rows = [];
  const paint = () => {
    for (const { it, hint, label } of rows) {
      const l = val(it.label);
      const sub = it.sub ? val(it.sub) : '';
      if (label.textContent !== l + sub) label.innerHTML = `${esc(l)}${sub ? `<small class="menu-sub">${esc(sub)}</small>` : ''}`;
      if (it.submenu) continue;
      const v = val(it.hint) || '';
      if (hint.textContent !== v) hint.textContent = v;
    }
  };
  const openSub = (it, b, focus = false) => {
    clearTimeout(hoverTimer);
    if (panels[level + 1] && panels[level + 1].__owner === b) return panels[level + 1];
    closeFrom(level);
    const sub = buildPanel(val(it.submenu), level + 1);
    sub.__owner = b;
    b.classList.add('hot');
    b.setAttribute('aria-expanded', 'true');
    document.body.append(sub);
    const r = b.getBoundingClientRect();
    place(sub, r.right + 2, r.top - 5, { beside: r });
    panels.push(sub);
    if (focus) {
      const first = sub.querySelector('button:not([disabled])');
      if (first) first.focus({ preventScroll: true });
    }
    return sub;
  };
  for (const it of items) {
    if (!it) continue;
    if (it === '-') {
      menu.append(h('hr'));
      continue;
    }
    if (it.heading) {
      menu.append(h('div.label', { text: it.label }));
      continue;
    }
    const b = h('button', { role: 'menuitem', type: 'button', class: it.danger ? 'danger' : '', disabled: it.disabled });
    if (it.title) b.title = it.title;
    if (it.pic) menu.classList.add('menu-pics'); // a row that is a picture (the ways to watch)
    b.innerHTML = `${it.pic ? `<span class="menu-pic">${it.pic}</span>` : it.icon ? icon(it.icon) : '<span class="menu-gap"></span>'}<span>${esc(val(it.label))}${it.sub ? `<small class="menu-sub">${esc(val(it.sub))}</small>` : ''}</span>${it.submenu ? `<span class="hint">${icon('chevronRight')}</span>` : '<span class="hint"></span>'}`;
    const hint = b.querySelector('.hint');
    if (it.submenu) {
      b.setAttribute('aria-haspopup', 'menu');
      b.setAttribute('aria-expanded', 'false');
    }
    rows.push({ it, b, hint, label: hint.previousElementSibling });
    // the mouse resting on a row opens its side menu; resting on a plain row puts the side menu away
    b.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      clearTimeout(hoverTimer);
      if (it.submenu) hoverTimer = setTimeout(() => b.isConnected && openSub(it, b), panels.length > level + 1 ? 220 : 90);
      else if (panels.length > level + 1) hoverTimer = setTimeout(() => closeFrom(level), 260);
    });
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (it.submenu) return void openSub(it, b);
      if (it.keep) {
        it.onClick && it.onClick();
        for (const p of panels) p.__paint && p.__paint();
        return;
      }
      closeMenu();
      it.onClick && it.onClick();
    });
    b.addEventListener('keydown', (e) => {
      if (it.submenu && (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ')) {
        openSub(it, b, true);
        e.preventDefault();
        e.stopPropagation();
      }
    });
    menu.append(b);
  }
  paint();
  menu.__paint = paint;
  // the mouse back on a side menu: it stays
  menu.addEventListener('pointerenter', () => panels.length === level + 1 && clearTimeout(hoverTimer));
  menu.addEventListener('keydown', (e) => {
    const btns = [...menu.querySelectorAll('button:not([disabled])')];
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      btns.length && btns[(i + 1) % btns.length].focus();
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      btns.length && btns[(i - 1 + btns.length) % btns.length].focus();
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && level > 0) {
      const owner = menu.__owner;
      closeFrom(level - 1);
      owner && owner.focus({ preventScroll: true });
      e.preventDefault();
    } else if (e.key === 'Escape') {
      if (level > 0) {
        const owner = menu.__owner;
        closeFrom(level - 1);
        owner && owner.focus({ preventScroll: true });
      } else closeMenu();
    } else return;
    e.stopPropagation();
  });
  return menu;
}

/**
 * items: [{label, icon, hint, title, danger, disabled, keep, onClick, submenu:[...]}, '-' , {label:'Group', heading:true}]
 * label, hint and submenu may be functions (read again each time they show).
 */
export function showMenu(x, y, items, { align = 'left' } = {}) {
  closeMenu();
  const menu = buildPanel(items, 0);
  document.body.append(menu);
  place(menu, x, y, { align });
  openMenu = menu;
  panels = [menu];
  // the keys work straight away, with no row lit up before you touch one
  menu.focus({ preventScroll: true });
  return menu;
}

document.addEventListener('mousedown', (e) => {
  if (openMenu && !panels.some((p) => p.contains(e.target))) closeMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openMenu && !panels.some((p) => p.contains(e.target))) closeMenu();
});
window.addEventListener('blur', closeMenu);
window.addEventListener('resize', closeMenu);

// ----------------------------------------------------------------- modals --
const modalStack = [];

export function modal({ title, body, footer, wide = false, onClose, dismissable = true }) {
  const backdrop = h('div.modal-backdrop');
  const box = h(`div.modal${wide ? '.wide' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const close = () => {
    backdrop.remove();
    const i = modalStack.indexOf(api);
    if (i >= 0) modalStack.splice(i, 1);
    document.body.classList.toggle('modal-open', modalStack.length > 0); // 4.1.7: toasts move clear of the window's buttons
    onClose && onClose();
  };
  const head = h('header', null, h('h2', { text: title }));
  if (dismissable) {
    const x = h('button.icon-btn', { type: 'button', title: 'Close', html: icon('x'), onclick: close });
    head.append(x);
  }
  const bodyEl = h('div.body');
  if (body) bodyEl.append(body);
  box.append(head, bodyEl);
  let footEl = null;
  if (footer) {
    footEl = h('footer');
    footEl.append(...[].concat(footer));
    box.append(footEl);
  }
  backdrop.append(box);
  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop && dismissable) close();
  });
  // 4.1.4: a new box always opens in front of the ones already open (a "Remove Alex?"
  // question used to open behind the Recordings window, which sits higher)
  let top = 0;
  for (const b of document.querySelectorAll('.modal-backdrop')) top = Math.max(top, parseInt(getComputedStyle(b).zIndex, 10) || 0);
  document.getElementById('overlays').append(backdrop);
  if (top && (parseInt(getComputedStyle(backdrop).zIndex, 10) || 0) <= top) backdrop.style.zIndex = String(top + 1);
  const api = { el: box, body: bodyEl, footer: footEl, close, dismissable };
  modalStack.push(api);
  document.body.classList.add('modal-open');
  setTimeout(() => {
    const f = box.querySelector('[autofocus], input, select, .btn.primary');
    if (f) f.focus();
  }, 30);
  return api;
}

export function topModal() {
  return modalStack[modalStack.length - 1] || null;
}

export function confirmDialog({ title, message, confirm = 'Continue', danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    const ok = h(`button.btn${danger ? '.danger' : '.primary'}`, { type: 'button', text: confirm });
    const cancel = h('button.btn.ghost', { type: 'button', text: 'Cancel' });
    const m = modal({
      title,
      body: h('p', { text: message }),
      footer: [cancel, ok],
      onClose: () => resolve(result),
    });
    ok.onclick = () => {
      result = true;
      m.close();
    };
    cancel.onclick = () => m.close();
  });
}

// ----------------------------------------------------------------- toasts --
let toastRoot = null;
export function toast({ title, message = '', kind = 'ok', actions = [], timeout = 5200 }) {
  if (!toastRoot) {
    toastRoot = h('div.toasts', { 'aria-live': 'polite' });
    document.body.append(toastRoot);
  }
  const ic = kind === 'err' ? 'alert' : kind === 'info' ? 'info' : 'check';
  const el = h(`div.toast.${kind}`, { role: kind === 'err' ? 'alert' : 'status' });
  el.innerHTML = `${icon(ic)}<div class="msg"><b>${esc(title)}</b>${message ? `<span>${esc(message)}</span>` : ''}</div>`;
  const act = h('div.act');
  // 4.1.7: buttons get their own row under the text (beside it, they squeezed the text into a thin column)
  const row = actions.length ? h('div.act-row') : null;
  for (const a of actions) {
    row.append(
      h('button.btn.small.ghost', {
        type: 'button',
        text: a.label,
        onclick: () => {
          a.onClick();
          remove();
        },
      })
    );
  }
  act.append(h('button.icon-btn', { type: 'button', title: 'Dismiss', html: icon('x'), style: { width: '24px', height: '24px' }, onclick: () => remove() }));
  el.append(act);
  if (row) {
    el.classList.add('has-actions');
    el.append(row);
  }
  toastRoot.append(el);
  while (toastRoot.children.length > 3) toastRoot.firstElementChild.remove();
  let t = setTimeout(() => remove(), kind === 'err' ? timeout * 2 : timeout);
  el.addEventListener('mouseenter', () => clearTimeout(t));
  el.addEventListener('mouseleave', () => (t = setTimeout(() => remove(), 2500)));
  function remove() {
    clearTimeout(t);
    el.remove();
  }
  return remove;
}

export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

/** fn at most once a picture, however often it's asked for (a burst of updates draws once). */
export function perFrame(fn) {
  let id = 0;
  return () => {
    if (!id)
      id = requestAnimationFrame(() => {
        id = 0;
        fn();
      });
  };
}

export function isTyping() {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
}

/**
 * The tone-key note in the corner. Pass a promise (what the rig answers) and it
 * says "Loading…" until the engine has really switched, then the result: the
 * screen never claims a tone change that didn't happen.
 * @param {number} number the key
 * @param {string} name the tone's name
 * @param {Promise<{ok:boolean,tone?:object,standIn?:boolean,error?:string}>} [done]
 */
export function toneToast(number, name, done, gel = '') {
  document.querySelector('.tone-toast')?.remove();
  // big enough to catch out of the corner of an eye while you play: the key, then the name
  const say = h('small.tt-say');
  const el = h('div.tone-toast', { role: 'status', style: gel ? { '--gel': gel } : null }, h('b.tt-key', { text: String(number) }), h('span.tt-main', null, h('span.tt-name', { text: name }), say));
  document.body.append(el);
  let timer = null;
  const leave = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 250);
    }, ms);
  };
  if (!done) return void leave(2000);
  el.classList.add('pending');
  say.textContent = 'loading…';
  const failed = (why) => {
    el.classList.add('bad');
    say.textContent = `didn’t change${why ? `: ${why}` : ''}`;
    leave(5000);
  };
  Promise.resolve(done).then((r) => {
    if (!el.isConnected) return;
    el.classList.remove('pending');
    if (!(r && r.ok)) return failed((r && r.error) || 'the sound engine didn’t answer.');
    say.textContent = '';
    leave(2000);
  }, () => {
    el.classList.remove('pending');
    failed('');
  });
}
export function holdButton(button,action){
 let timer=null,start=0,held=false;const stop=()=>{clearTimeout(timer);timer=null;};
 button.onpointerdown=e=>{if(e.button!==0)return;stop();held=true;start=performance.now();button.setPointerCapture(e.pointerId);action(1);const repeat=()=>{if(!button.isConnected)return stop();action(performance.now()-start>1600?3:1);timer=setTimeout(repeat,performance.now()-start>1600?65:120);};timer=setTimeout(repeat,380);};
 button.onpointerup=stop;button.onpointercancel=stop;button.onlostpointercapture=stop;button.onclick=e=>{if(e.detail===0||!held)action(1);held=false;};
}

/**
 * A small "Guitar" / "Bass" tag for what Stagehand thinks is plugged in, so a wrong
 * guess is easy to spot.
 * @param {object} rig the rig (rig.js)
 */
export function instrumentTag(rig){
 const inst=rig&&rig.instrument;if(!inst)return '';
 const label=inst==='bass'?'Bass':'Guitar';
 const how='set in Settings';
 return `<span class="inst-tag" title="${esc(label)} (${how})">${label}</span>`;
}

/**
 * 4.24: bring `live` up to date with `fresh` (built the same way) without replacing what didn't change:
 * the same element (same tag and the same page, list or label) keeps its node, its pictures and its
 * place on screen, and only its changed attributes and words are set; anything else is swapped in.
 * Rebuilding a whole menu on every page change made it blink (pictures reloaded, hover lost).
 */
export function morph(live, fresh) {
  const idOf = (n) => (n.nodeType === 1 ? `${n.tagName}|${n.dataset.page || ''}|${n.dataset.kind || ''}|${n.dataset.setlist || ''}|${n.dataset.id || ''}|${n.getAttribute('title') || ''}|${n.tagName === 'IMG' ? n.getAttribute('src') : ''}` : `#${n.nodeType}`);
  const a = [...live.childNodes];
  const b = [...fresh.childNodes];
  for (let i = 0; i < b.length; i++) {
    const x = a[i];
    const y = b[i];
    if (!x) {
      live.append(y);
      continue;
    }
    if (x.isEqualNode(y)) continue;
    if (x.nodeType === 3 && y.nodeType === 3) {
      x.nodeValue = y.nodeValue;
      continue;
    }
    // a picture that changes keeps showing the old one until the new one is ready (no blank frame)
    if (x.nodeType === 1 && y.nodeType === 1 && x.tagName === 'IMG' && y.tagName === 'IMG' && x.getAttribute('src') !== y.getAttribute('src')) {
      const src = y.getAttribute('src');
      for (const { name, value } of [...y.attributes]) if (name !== 'src' && x.getAttribute(name) !== value) x.setAttribute(name, value);
      x.__want = src;
      if (!src) {
        x.removeAttribute('src'); // (no picture here: it asked for a file called “null”)
        continue;
      }
      const pre = new Image();
      pre.src = src;
      (pre.decode ? pre.decode() : Promise.resolve()).catch(() => {}).then(() => {
        if (x.__want === src) x.setAttribute('src', src);
      });
      continue;
    }
    if (x.nodeType !== 1 || y.nodeType !== 1 || idOf(x) !== idOf(y) || x.tagName === 'INPUT') {
      live.replaceChild(y, x);
      continue;
    }
    for (const { name } of [...x.attributes]) if (!y.hasAttribute(name)) x.removeAttribute(name);
    for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
    morph(x, y);
  }
  for (let i = b.length; i < a.length; i++) a[i].remove();
}
