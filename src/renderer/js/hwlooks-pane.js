/**
 * The highway's style, background and graphics settings.
 * 4.31: two sizes. On the quick menu's Look page (drawerLooks): style tiles, the
 * background, one quality row and a button to the rest. In Settings › Highway (lookSection): a big
 * picture of the style, every style with a line about it, the background, Fine-tune for the style
 * in use (brightness and effects) and the graphics presets, a frame rate cap and the counter.
 * The style decides everything else (fog, reflections, glow, note finish): fewer knobs, more styles.
 * Changes are saved and used at once; each block redraws itself when something changes.
 */
import { mark } from './settingsmap.js';
import { h } from './ui.js';
import { THEMES, THEME_SETTINGS, loadLooks, saveLooks, onLooks, themeById, themeSettings, applyPreset } from './hwlooks.js';
import { VENUES, VENUE_ALIAS, venueThumb } from './venues.js';

const PRESET_ROWS = [
  ['auto', 'Auto', 'Keeps it smooth: the fancy bits go first, sharpness last.'],
  ['low', 'Low', 'Older laptop? Every note still lands in the same place.'],
  ['medium', 'Medium', 'The middle: a little less sharp, softer glow, simpler reflections.'],
  ['high', 'High', 'The full show, for most PCs.'],
  ['ultra', 'Ultra', 'Your graphics card asked for a challenge.'],
];
const FX_ROWS = [['full', 'Full', 'Everything the style does'], ['calm', 'Calm', 'Smaller, softer hit effects and nothing moving in the room'], ['off', 'Off', 'No hit effects and nothing moving: just the notes']];

/** The style's picture, rendered from the real highway (big: the large one). */
export const styleThumb = (id, big) => `art/hwstyles/${id}${big ? '-big' : ''}.webp`;

function seg(label, sub, options, cur, onPick) {
  const row = h('div.hl-row', null, h('div.hl-row-t', null, h('b', { text: label }), sub ? h('small', { text: sub }) : null));
  const g = h('div.hl-seg', { role: 'group', 'aria-label': label });
  for (const [v, text, tip] of options) {
    const b = h('button', { type: 'button', text, title: tip || null, 'aria-pressed': String(cur === v) });
    b.onclick = () => onPick(v);
    g.append(b);
  }
  row.append(g);
  return row;
}

function slider(label, sub, spec, cur, fmt, onSet) {
  const out = h('output', { text: fmt(cur) });
  const r = h('input', { type: 'range', min: String(spec.min), max: String(spec.max), step: String(spec.step), value: String(cur), 'aria-label': label });
  r.oninput = () => (out.textContent = fmt(Number(r.value)));
  r.onchange = () => onSet(Number(r.value));
  return h('div.hl-row', null, h('div.hl-row-t', null, h('b', { text: label }), sub ? h('small', { text: sub }) : null), h('div.hl-range', null, r, out));
}

function sw(label, sub, on, onFlip) {
  const b = h('button.hl-switch', { type: 'button', role: 'switch', 'aria-checked': String(!!on) }, h('span.hl-knob'), h('span.hl-row-t', null, h('b', { text: label }), sub ? h('small', { text: sub }) : null));
  b.onclick = () => onFlip(!on);
  return b;
}

function fold(cls, label, value, open, onToggle, body) {
  const head = h('button.hl-fold-head', { type: 'button', 'aria-expanded': String(!!open) }, h('span.hl-fold-l', { text: label }), h('b', { text: value }), h('span.hl-caret', { 'aria-hidden': 'true', text: open ? '▾' : '▸' }));
  head.onclick = () => onToggle(head.getAttribute('aria-expanded') !== 'true'); // 4.35.1: may be updated in place
  body.hidden = !open;
  return h(`div.hl-fold.${cls}`, null, head, body);
}

const pct = (v) => `${Math.round(v * 100)}%`;
const hwPrefs = () => {
  try { return JSON.parse(localStorage.getItem('stagehand.highway') || '{}') || {}; } catch (_) { return {}; }
};
const tellHighway = (key, value) => window.dispatchEvent(new CustomEvent('stagehand:highway-pref', { detail: { key, value } }));

function change(fn) {
  const st = structuredClone(loadLooks());
  fn(st);
  saveLooks(st);
}
const pickStyle = (id) => change((s) => {
  // Show the eclipse on selection. The background picker can still replace it.
  if (id === 'totality' && s.theme !== id) s.bg = 'own';
  s.theme = id;
});
const setTheme = (k, v) => change((st) => {
  st.per[st.theme] = { ...(st.per[st.theme] || {}), [k]: v };
});
const setGfx = (k, v) => change((st) => (st.gfx = { ...st.gfx, [k]: v }));

/**
 * Swap a block's contents without the menu around it jumping: the block keeps its height until the
 * new pictures are ready (an empty block for a moment let the side menu snap back to the top).
 */
function swap(el, ...kids) {
  const hgt = el.isConnected ? el.offsetHeight : 0;
  if (hgt) el.style.minHeight = `${hgt}px`;
  el.replaceChildren(...kids.filter(Boolean));
  if (!hgt) return;
  const pics = [...el.querySelectorAll('img')].map((i) => (i.complete ? null : i.decode().catch(() => {}))).filter(Boolean);
  Promise.all(pics).then(() => requestAnimationFrame(() => (el.style.minHeight = '')));
}

/** A block that redraws itself on any change to the looks, and stops once it's gone. */
function live(el, paint) {
  paint();
  const off = onLooks(() => {
    if (!el.isConnected) return off();
    paint();
  });
  return el;
}

/** Style tiles: the rendered picture and the name. */
function styleTiles(st, { lines = false } = {}) {
  const grid = h(`div.hl-styles${lines ? '.hl-gallery' : ''}`, { role: 'radiogroup', 'aria-label': 'Highway style' });
  for (const t of THEMES) {
    const on = st.theme === t.id;
    const b = h('button.hl-style', { type: 'button', role: 'radio', 'aria-checked': String(on), title: lines ? t.wink : `${t.name}: ${t.about}` },
      h('span.hl-pic', null, h('img', { src: styleThumb(t.id), alt: '', draggable: 'false' })),
      h('span.hl-style-n', { text: t.name }),
      lines ? h('small.hl-style-l', { text: t.about }) : null,
      t.isNew ? h('em.hl-new', { text: 'New' }) : null);
    b.onclick = () => pickStyle(t.id);
    grid.append(b);
  }
  return grid;
}

function qualityRow(st, label = 'Graphics quality') {
  const row = seg(label, null, PRESET_ROWS, st.gfx.preset, (v) => change((s) => (s.gfx = applyPreset(s.gfx, v))));
  row.classList.add('hl-quality');
  return row;
}

/**
 * The background: the style's own room first, then every venue and moving background (new ones show
 * up here by themselves). o: venue() the venue in use, pick(id) to use one, open/onFold for the fold.
 */
function backgroundPicker(st, o) {
  const own = (st.bg || 'own') === 'own';
  const cur = o.venue();
  const grid = h('div.hw-venues.hl-bgs');
  const ownBtn = h('button.hw-venue.hl-own', { type: 'button', title: 'The room that comes with the style', 'aria-pressed': String(own) }, h('img', { src: styleThumb(st.theme), alt: '' }), h('span', { text: 'Style’s room' }));
  ownBtn.onclick = () => change((s) => (s.bg = 'own'));
  grid.append(ownBtn);
  for (const v of VENUES) {
    const th = venueThumb(v);
    const b = h('button.hw-venue', { type: 'button', title: v.name, 'data-v': v.id, 'aria-pressed': String(!own && cur === v.id) }, th ? h('img', { src: th, alt: '' }) : h(v.scene ? `i.fluid.sc-${v.scene}` : v.fluid ? 'i.fluid' : 'i.plain'), h('span', { text: v.name }));
    b.onclick = () => {
      o.pick(v.id);
      if ((loadLooks().bg || 'own') === 'own') change((s) => (s.bg = 'venue'));
      else o.redraw && o.redraw();
    };
    grid.append(b);
  }
  return fold('hl-bg-fold', 'Background', bgName(own, cur), o.open(), (v) => o.onFold(v), grid);
}
const bgName = (own, cur) => (own ? 'Style’s own room' : (VENUES.find((x) => x.id === cur) || {}).name || 'Venue');

/**
 * 4.35.1: the pullout's blocks brought up to date where they are: a pick only moves the highlight
 * (rebuilding the whole part on every click re-made every picture in it).
 */
function syncDrawer(el, st, o) {
  const own = (st.bg || 'own') === 'own';
  const cur = o.venue();
  const about = el.querySelector(':scope > .hl-row .hl-row-t small');
  if (about) about.textContent = themeById(st.theme).about;
  el.querySelectorAll('.hl-styles .hl-style').forEach((b, i) => b.setAttribute('aria-checked', String(!!THEMES[i] && THEMES[i].id === st.theme)));
  const ownBtn = el.querySelector('.hl-own');
  if (ownBtn) {
    ownBtn.setAttribute('aria-pressed', String(own));
    const img = ownBtn.querySelector('img');
    const src = styleThumb(st.theme);
    if (img && img.getAttribute('src') !== src) img.setAttribute('src', src);
  }
  el.querySelectorAll('.hw-venue[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(!own && cur === b.dataset.v)));
  const f = el.querySelector('.hl-bg-fold');
  if (f) {
    const open = !!o.bgOpen();
    const head = f.querySelector('.hl-fold-head');
    head.setAttribute('aria-expanded', String(open));
    head.querySelector('b').textContent = bgName(own, cur);
    head.querySelector('.hl-caret').textContent = open ? '▾' : '▸';
    f.querySelector('.hl-bgs').hidden = !open;
  }
  el.querySelectorAll('.hl-quality .hl-seg button').forEach((b, i) => b.setAttribute('aria-pressed', String(!!PRESET_ROWS[i] && PRESET_ROWS[i][0] === st.gfx.preset)));
}

/**
 * The highway pullout's part. o: venue(), pick(id), bgOpen(), onBgFold(v), more() (opens Settings ›
 * Highway).
 */
export function drawerLooks(o) {
  const el = h('div.hl-looks.hl-drawer');
  let built = false;
  const paint = () => {
    const st = loadLooks();
    if (built) return syncDrawer(el, st, o);
    built = true;
    const more = h('button.btn.small.hl-more', { type: 'button', text: 'More highway settings' });
    more.onclick = () => o.more();
    swap(el,
      h('div.hl-row', null, h('div.hl-row-t', null, h('b', { text: 'Style' }), h('small', { text: themeById(st.theme).about }))),
      styleTiles(st),
      backgroundPicker(st, { venue: o.venue, pick: o.pick, open: o.bgOpen, onFold: (v) => (o.onBgFold(v), paint()), redraw: paint }),
      qualityRow(st),
      more
    );
  };
  return live(el, paint);
}

/** Settings › Highway: the style, the graphics, then the caller's own rows, the background and the rest. */
export function lookSection(setting, rows = []) {
  const el = h('div.hl-page');
  let tuneOpen = false;
  let bgOpen = false;
  const venueNow = () => {
    const p = hwPrefs();
    return VENUE_ALIAS[p.venue] || p.venue || 'warehouse';
  };
  const looks = (id, ...kids) => mark(h('div.hl-looks.hl-full', null, ...kids), id);
  const paint = () => {
    const st = loadLooks();
    const t = themeById(st.theme);
    swap(el, looks('highway-style', h('div.hl-row-t', null, h('b', { text: 'Style' }), h('small', { text: `${t.about} ${t.wink}` })), styleTiles(st, { lines: true })),
    quality(st),
    ...rows,
    looks('highway-background', backgroundPicker(st, {
      venue: venueNow,
      pick: (id) => tellHighway('venue', id),
      open: () => bgOpen,
      onFold: (v) => ((bgOpen = v), paint()),
      redraw: () => setTimeout(paint, 0),
    })),
    looks('fine-tune', fineTune(st, t)),
    ...graphics(st));
  };

  function quality(st) {
    const seg = h('div.disp-seg', { role: 'radiogroup', 'aria-label': 'Graphics quality' });
    for (const [id, name, line] of PRESET_ROWS) {
      const b = h('button', { type: 'button', role: 'radio', title: line, 'aria-checked': String(st.gfx.preset === id), 'aria-pressed': String(st.gfx.preset === id), text: name });
      b.onclick = () => change((s) => (s.gfx = applyPreset(s.gfx, id)));
      seg.append(b);
    }
    return mark(setting('Graphics quality', 'Low to Ultra: how much the graphics card does. None of these adds any delay, and every note stays in the same place.', seg), 'graphics-quality');
  }

  function fineTune(st, t) {
    const s = themeSettings(st, t.id);
    const box = h('div.hl-theme-opts');
    box.append(
      slider('Brightness', 'The whole highway, darker or lighter. Labels stay as they are.', THEME_SETTINGS.bright, s.bright, pct, (v) => setTheme('bright', v)),
      seg('Effects', t.sig.amb === 'none' ? 'The light and effects on a hit: Calm makes them smaller and softer, Off leaves them out.' : 'The light and effects on a hit, and the style’s movement in the room.', FX_ROWS, s.fx, (v) => setTheme('fx', v))
    );
    const reset = h('button.btn.small.hl-reset', { type: 'button', text: `Reset ${t.name}` });
    reset.onclick = () => change((st2) => delete st2.per[st2.theme]);
    box.append(reset);
    return fold('hl-tune-fold', `Fine-tune ${t.name}`, st.per[t.id] ? 'Changed' : 'As made', tuneOpen, (v) => ((tuneOpen = v), paint()), box);
  }

  function graphics(st) {
    const g = st.gfx;
    return [
      looks('fps-cap', seg('Frame rate cap', 'Fewer pictures a second: a cooler, quieter PC. The song and scoring keep their own timing.', [[0, 'Screen'], [30, '30'], [60, '60'], [120, '120']], g.fpsCap, (v) => setGfx('fpsCap', v))),
      looks('show-fps', sw('Show frame rate', 'A small counter in the corner: pictures a second and how busy the graphics card is.', !!hwPrefs().showFps, (v) => {
        tellHighway('showFps', v);
        setTimeout(paint, 0);
      })),
    ];
  }

  return live(el, paint);
}
