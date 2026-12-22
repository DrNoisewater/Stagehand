/**
 * 4.61: the ghost menu. With the settings panel closed, a mouse on its way towards it brings up a light,
 * see-through strip at the right edge with what you reach for most: the song's volume, your guitar's
 * volume, your part in the song on or off, the speed, and the whole menu. It turns solid when the
 * pointer gets there and fades away when the pointer goes elsewhere.
 *
 * It's only an extra: everything on it is also in the top bar or in Sound & settings, and it sets the very
 * same values through the same setters.
 */
import { h, icon } from './ui.js';
import { knobDrag } from './knobdrag.js';

const PIANO_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M9.2 13v6M14.8 13v6M8 5v8h2.6V5M13.4 5v8H16V5"/></svg>';
const GUITAR = '<path d="M11.4 12.6c1.7 1.7 1 3.1-.2 4.2-1 .9-.8 2-1.700 3-1.400 1.400-3.800 1-5.300-.6S2.200 15.300 3.600 14c1-.9 2.100-.700 3-1.700 1.200-1.200 2.600-1.900 4.800.3z"/><path d="M11 13l7.500-7.500M17.200 4.600l2.200-2 2 2-2 2.200zM6.300 15.600l2.100 2.100"/>';
const GUITAR_IC = `<svg viewBox="0 0 24 24" aria-hidden="true">${GUITAR}</svg>`;
// your part in the recording: the guitar on a record
const PART_IC = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><g transform="translate(3.8 3.8) scale(.7)" stroke-width="2.4">${GUITAR}</g></svg>`;
const NEAR = 28; // px round the strip that count as being on it
const CARE_MS = 900; // how long the ghost waits when the pointer stops caring …
const LEAVE_MS = 550; // … and how long the solid strip waits once you've left it
const REST_MS = 130; // a pause this long starts a new movement
const AFTER_CLICK_MS = 500;

/** What a mouse is doing, from its moves: where the movement started and how fast it goes (px a ms, smoothed). */
export const newPath = () => ({ x: 0, y: 0, t: -1e9, sx: 0, sy: 0, vx: 0, vy: 0, n: 0 });
export function movePath(p, x, y, t) {
  const dt = t - p.t;
  if (dt > REST_MS) {
    p.sx = x;
    p.sy = y;
    p.vx = p.vy = p.n = 0;
  } else if (dt > 0) {
    const k = p.n ? Math.min(1, dt / 45) : 1; // about the last twentieth of a second
    p.vx += ((x - p.x) / dt - p.vx) * k;
    p.vy += ((y - p.y) / dt - p.vy) * k;
    p.n++;
  } else return p;
  p.x = x;
  p.y = y;
  p.t = t;
  return p;
}
/**
 * Is this movement on its way to the strip? r: { left, top, right, bottom }. Not a twitch (90 px in one go),
 * not a crawl, pointing at it (within about 25° of its middle, or straight at it), both now and over the
 * whole movement, and near enough to be there within about a second.
 */
export function headingFor(p, r) {
  const gone = Math.hypot(p.x - p.sx, p.y - p.sy);
  const v = Math.hypot(p.vx, p.vy);
  if (gone < 90 || v < 0.35 || p.n < 3) return false;
  const cx = (r.left + r.right) / 2;
  const cy = (r.top + r.bottom) / 2;
  const far = Math.hypot(cx - p.x, cy - p.y);
  if (far / v > 1300) return false;
  const aims = (dx, dy, fx, fy) => {
    const d = Math.hypot(dx, dy) || 1;
    const tx = cx - fx;
    const ty = cy - fy;
    const t = Math.hypot(tx, ty) || 1;
    if ((dx * tx + dy * ty) / (d * t) > 0.9) return true;
    // or its line crosses the strip's box
    for (const x of [r.left, r.right]) {
      const k = (x - fx) / dx;
      if (k > 0 && fy + dy * k > r.top && fy + dy * k < r.bottom) return true;
    }
    return false;
  };
  return aims(p.vx, p.vy, p.x, p.y) && aims(p.x - p.sx, p.y - p.sy, p.sx, p.sy);
}

/**
 * on: { songLevel, setSong, yours (→ what you play: "Your guitar"), yourLevel, setYours, muted, setMuted, canMute,
 *       part (→ { label, on } or null), flipPart, speed, openSpeed(anchor), openMenu, levels(out: [song, you] 0..1),
 *       allowed(look), below (px) }
 */
export function createGhostMenu(root, on) {
  let shown = false;
  let solid = false;
  let dragging = 0;
  let timer = 0;
  let clickAt = -1e9;
  const path = newPath();

  function fader(id, name, color, get, set, mute = null) { // mute: { get, set, can } when it has a mute of its own
    const fill = h('i.hw-ghost-fill');
    const live = h('i.hw-ghost-live');
    const ic = h('button.hw-ghost-ic', { type: 'button', tabindex: '-1' });
    const el = h(`div.hw-ghost-fader.${id}`, { role: 'slider', tabindex: '-1', 'aria-label': name(), 'aria-valuemin': '0', 'aria-valuemax': '100', style: { '--gel': color } }, live, fill, ic);
    const f = { el, last: '', lv: 0, was: 0 };
    const to = (v) => {
      set(Math.max(0, Math.min(1, v)));
      f.paint();
    };
    f.paint = () => {
      const v = Math.max(0, Math.min(1, get()));
      const off = v <= 0.01 || !!(mute && mute.get());
      const label = name();
      const key = `${Math.round(v * 200)}|${off}|${label}`;
      if (key === f.last) return;
      f.last = key;
      fill.style.transform = `scaleY(${v})`;
      el.classList.toggle('silent', off);
      el.setAttribute('aria-label', label);
      el.setAttribute('aria-valuenow', String(Math.round(v * 100)));
      el.title = off ? `${label}: silent` : `${label}: ${Math.round(v * 100)}%`;
      ic.title = off ? 'Turn it back on' : 'Silence it';
      ic.setAttribute('aria-label', ic.title);
      ic.innerHTML = off ? icon('volumeOff') : label === 'Your piano' ? PIANO_IC : id === 'you' ? GUITAR_IC : icon('music');
    };
    // up or right is more, as on every knob; the wheel too. A click on the strip itself goes there.
    let v0 = 0;
    let at = 0;
    knobDrag(el, {
      start: (e) => {
        if (e.target.closest('.hw-ghost-ic')) return false;
        v0 = get();
        at = e.clientY;
        dragging++;
      },
      move: (px) => {
        if (px > 0 && mute && mute.get()) mute.set(false);
        v0 = Math.max(0, Math.min(1, v0 + px / 150));
        to(v0);
      },
      end: (moved) => {
        dragging = Math.max(0, dragging - 1);
        const r = el.getBoundingClientRect();
        if (moved < 3) to((r.bottom - at) / r.height);
        care(LEAVE_MS);
      },
    });
    el.addEventListener('wheel', (e) => { e.preventDefault(); to(get() - Math.sign(e.deltaY) * (e.shiftKey ? 0.01 : 0.03)); care(LEAVE_MS); }, { passive: false });
    ic.onclick = () => {
      if (el.classList.contains('silent')) {
        if (mute && mute.get()) mute.set(false);
        if (get() <= 0.01) to(f.was || 0.8);
      } else if (mute && mute.can()) mute.set(true);
      else {
        f.was = get();
        to(0);
      }
      f.last = '';
      f.paint();
    };
    return f;
  }

  const song = fader('master', () => 'Song volume', '#ffb547', on.songLevel, on.setSong);
  // the same mute as the top bar's guitar button (the piano has none: its volume goes to 0)
  const you = fader('you', on.yours, '#ff6b3d', on.yourLevel, on.setYours, { get: on.muted, set: on.setMuted, can: on.canMute });
  const part = h('button.hw-ghost-btn.part', { type: 'button', tabindex: '-1' });
  const speed = h('button.hw-ghost-btn.speed', { type: 'button', tabindex: '-1', title: 'Practice speed' });
  const all = h('button.hw-ghost-btn.all', { type: 'button', tabindex: '-1', title: 'Open Sound & settings', 'aria-label': 'Open Sound and settings', html: icon('sliders') });
  part.onclick = () => {
    on.flipPart();
    paint();
  };
  speed.onclick = () => on.openSpeed(speed);
  all.onclick = () => {
    hide(true);
    on.openMenu();
  };
  const el = h('div.hw-ghost', { 'aria-hidden': 'true' }, h('div.hw-ghost-faders', null, song.el, you.el), h('div.hw-ghost-btns', null, part, speed, all));
  root.append(el);

  let partKey = '';
  let speedKey = '';
  function paint() {
    song.paint();
    you.paint();
    const p = on.part();
    const key = p ? `${p.label}|${p.on}` : '';
    if (key !== partKey) {
      partKey = key;
      part.hidden = !p;
      if (p) {
        part.classList.toggle('off', !p.on);
        part.innerHTML = `${PART_IC}<i class="cross"></i>`;
        part.title = p.on ? `Take the ${p.label} out of the song (you play it)` : `Put the ${p.label} back in the song`;
        part.setAttribute('aria-label', part.title);
      }
    }
    const s = `${Math.round(on.speed() * 100)}%`;
    if (s !== speedKey) {
      speedKey = s;
      speed.textContent = s;
      speed.classList.toggle('slow', on.speed() < 0.995);
    }
  }

  let box = null; // where the strip is (measured when it may be needed, not on every move)
  function place() {
    el.style.top = `${Math.round(on.below())}px`;
    const r = el.getBoundingClientRect();
    // (it slides a little as it fades in: measured from the edge it sits at)
    const w = el.offsetWidth;
    const right = root.getBoundingClientRect().right - 16;
    box = { left: right - w, right, top: r.top, bottom: r.top + el.offsetHeight };
  }
  function show() {
    if (shown) return;
    if (!on.allowed(true)) return;
    paint();
    place();
    shown = true;
    el.classList.add('on');
    el.setAttribute('aria-hidden', 'false');
  }
  function firm(yes) {
    if (solid === yes) return;
    solid = yes;
    el.classList.toggle('solid', yes);
  }
  function hide(now = false) {
    clearTimeout(timer);
    timer = 0;
    if (!shown) return;
    if (!now && (dragging || document.querySelector('.speed-pop'))) return care(LEAVE_MS);
    shown = false;
    firm(false);
    el.classList.remove('on');
    el.setAttribute('aria-hidden', 'true');
    if (el.contains(document.activeElement)) document.activeElement.blur(); // Space goes back to play and pause
    path.t = -1e9;
  }
  /** Fades away this long from now, unless something keeps it. */
  function care(ms) {
    clearTimeout(timer);
    timer = shown && !inside() ? setTimeout(hide, ms) : 0;
  }
  const inside = () => !!box && path.x > box.left - NEAR && path.x < box.right + NEAR + 40 && path.y > box.top - NEAR && path.y < box.bottom + NEAR;

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || dragging || document.pointerLockElement) return;
    if (e.buttons || !on.allowed(false)) {
      path.t = -1e9;
      if (shown && !e.buttons) hide(true);
      return;
    }
    const t = e.timeStamp || performance.now();
    if (shown) {
      movePath(path, e.clientX, e.clientY, t);
      if (inside()) {
        clearTimeout(timer);
        timer = 0;
        firm(true);
      } else {
        const was = solid;
        firm(false);
        if (was) care(LEAVE_MS);
        else if (headingFor(path, box) || !timer) care(CARE_MS);
      }
      return;
    }
    movePath(path, e.clientX, e.clientY, t);
    if (t - clickAt < AFTER_CLICK_MS || path.n < 3) return;
    if (!box || path.n % 8 === 3) place();
    const edge = path.x > box.right - 6 && path.y > box.top - NEAR && path.y < box.bottom + NEAR;
    if (edge || headingFor(path, box)) {
      show();
      care(CARE_MS);
    }
  }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    clickAt = e.timeStamp || performance.now();
    if (shown && !el.contains(e.target) && !(e.target.closest && e.target.closest('.speed-pop'))) hide(true);
    else path.t = -1e9;
  }, true);
  // a focused button here must not swallow the highway's Space
  el.addEventListener('click', () => el.contains(document.activeElement) && document.activeElement.blur());

  const lv = [0, 0];
  /** The live level inside a fader: up at once, down slowly (only when it moved: no style work for a still one). */
  function meter(f, v) {
    const x = Math.max(0, Math.min(1, v));
    const next = Math.round((x > f.lv ? x : f.lv + (x - f.lv) * 0.15) * 200) / 200;
    if (next !== f.lv) f.el.firstChild.style.transform = `scaleY(${(f.lv = next)})`;
  }

  return {
    el,
    get shown() { return shown; },
    show, // tests
    hide,
    /** Every frame while the highway is open: nothing to do while it's away. */
    frame() {
      if (!shown) return;
      if (!dragging && !on.allowed(false)) return hide(true);
      paint();
      on.levels(lv);
      meter(song, lv[0]);
      meter(you, lv[1]);
    },
  };
}
