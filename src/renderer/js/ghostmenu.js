/**
 * The quick menu's way in and out (its pages are in quickmenu.js). A mouse on its way to the right edge brings it
 * up light and see-through; it turns solid when the pointer gets there and fades away when the pointer goes
 * elsewhere. The gear at the top right opens the same menu and it stays until you close it (pinned).
 */
import { h, icon } from './ui.js';
import { createQuickPages } from './quickmenu.js';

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

/** on: what the pages need (quickmenu.js), and allowed(look), below (px), pinned(yes): told when it's pinned or let go. */
export function createGhostMenu(root, on) {
  let shown = false;
  let solid = false;
  let pinned = false;
  let dragging = 0;
  let timer = 0;
  let clickAt = -1e9;
  const path = newPath();
  const pages = createQuickPages(on, {
    busy: (d) => {
      dragging = Math.max(0, dragging + d);
      if (!dragging) care(LEAVE_MS);
    },
    away: () => hide(true),
  });
  const shut = h('button.qm-x', { type: 'button', tabindex: '-1', title: 'Close (Esc)', 'aria-label': 'Close the quick menu', html: icon('x') });
  shut.onclick = () => hide(true);
  const el = h('div.hw-ghost', { 'aria-hidden': 'true', role: 'region', 'aria-label': 'Quick menu' }, pages.el, shut);
  root.append(el);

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
    if (!pinned && !on.allowed(true)) return;
    pages.arrive();
    pages.paint(true);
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
    if (!shown || (pinned && !now)) return;
    if (!now && dragging) return care(LEAVE_MS);
    shown = false;
    firm(false);
    if (pinned) {
      pinned = false;
      el.classList.remove('pinned');
      on.pinned(false);
    }
    el.classList.remove('on');
    el.setAttribute('aria-hidden', 'true');
    if (el.contains(document.activeElement)) document.activeElement.blur(); // Space goes back to play and pause
    path.t = -1e9;
  }
  /** Opens and stays, on this page if given (the gear, U for the tuner). */
  function pin(page = '') {
    pinned = true;
    el.classList.add('pinned');
    if (page) pages.show(page);
    clearTimeout(timer);
    timer = 0;
    if (!shown) show();
    firm(true);
    on.pinned(true);
  }
  /** Fades away this long from now, unless something keeps it. */
  function care(ms) {
    clearTimeout(timer);
    timer = shown && !pinned && !inside() ? setTimeout(hide, ms) : 0;
  }
  const inside = () => !!box && path.x > box.left - NEAR && path.x < box.right + NEAR + 40 && path.y > box.top - NEAR && path.y < box.bottom + NEAR;

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || dragging || pinned || document.pointerLockElement) return;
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
    if (shown && !pinned && !el.contains(e.target)) hide(true);
    else path.t = -1e9;
  }, true);
  // a focused button here must not swallow the highway's Space
  el.addEventListener('click', () => el.contains(document.activeElement) && document.activeElement.blur());

  return {
    el,
    pages,
    get shown() { return shown; },
    get pinned() { return pinned; },
    show, // tests
    hide,
    pin,
    /** Every frame while the highway is open: nothing to do while it's away. */
    frame() {
      if (!shown) return;
      if (!pinned && !dragging && !on.allowed(false)) return hide(true);
      pages.frame();
    },
  };
}
