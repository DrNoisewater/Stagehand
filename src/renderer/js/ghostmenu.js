/**
 * The quick menu's way in and out (its pages are in quickmenu.js). A mouse on its way to the right edge brings it
 * up light and see-through; it turns solid when the pointer gets there and fades away when the pointer goes
 * elsewhere.
 * 4.74: it always gets out of the way again, however it came: only its pin keeps it. The gear at the top right opens it
 * and gives you time to get there (called); U opens it for the tuner, and it stays while you tune, until the song starts
 * (held).
 */
import { h, icon } from './ui.js';
import { createQuickPages } from './quickmenu.js';

const NEAR = 28; // px round the strip that count as being on it
const CARE_MS = 900; // how long the ghost waits when the pointer stops caring …
const LEAVE_MS = 550; // … and how long the solid strip waits once you've left it
const REST_MS = 130; // a pause this long starts a new movement
const AFTER_CLICK_MS = 500;
const CALLED_MS = 6000; // opened from the gear or Go to: how long it waits for you to come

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
 * on: what the pages need (quickmenu.js), and allowed(look), below (px), rolling (is the song playing), gear (its button),
 * pinned(yes): told when it's pinned or let go; changed(): told when it opens or closes.
 */
export function createGhostMenu(root, on) {
  let shown = false;
  let solid = false;
  let pinned = false; // you pinned it: it stays until you unpin or close it
  let called = false; // opened from the gear or Go to, and you aren't there yet
  let held = false; // open for the tuner: your hands are on the guitar
  let used = false; // opened on purpose or clicked in: the gear closes it
  let rolled = false; // the song was playing a moment ago
  let dragging = 0;
  let timer = 0;
  let clickAt = -1e9;
  const path = newPath();
  const pages = createQuickPages(on, {
    busy: (d) => {
      dragging = Math.max(0, dragging + d);
      if (dragging) return;
      letGo();
      care(LEAVE_MS);
    },
    away: () => hide(true),
  });
  const shut = h('button.qm-x', { type: 'button', tabindex: '-1', title: 'Close (Esc)', 'aria-label': 'Close the quick menu', html: icon('x') });
  shut.onclick = () => hide(true);
  const pinBtn = h('button.qm-pin', { type: 'button', tabindex: '-1', html: icon('pin') });
  pinBtn.onclick = () => setPinned(!pinned);
  const el = h('div.hw-ghost', { 'aria-hidden': 'true', role: 'region', 'aria-label': 'Quick menu' }, pages.el, h('div.qm-ends', null, pinBtn, shut));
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
  // its pages aren't the same height: one measured on a taller page kept it up with the mouse well below it
  new ResizeObserver(() => shown && place()).observe(el);
  function paintPin(yes) {
    el.classList.toggle('pinned', yes);
    pinBtn.title = yes ? 'Unpin: it gets out of the way again' : 'Pin it: stays open while you play';
    pinBtn.setAttribute('aria-label', yes ? 'Unpin the quick menu' : 'Pin the quick menu');
    pinBtn.setAttribute('aria-pressed', String(yes));
  }
  paintPin(false);
  function setPinned(yes) {
    pinned = yes;
    called = held = false;
    if (yes) used = true;
    paintPin(yes);
    on.pinned(yes);
    care(LEAVE_MS);
  }
  function show() {
    if (shown) return;
    if (!pinned && !called && !held && !on.allowed(true)) return;
    pages.arrive();
    pages.paint(true);
    place();
    shown = true;
    el.classList.add('on');
    el.setAttribute('aria-hidden', 'false');
    on.changed();
  }
  function firm(yes) {
    if (solid === yes) return;
    solid = yes;
    el.classList.toggle('solid', yes);
  }
  /** Nothing in it keeps the keys: Space goes back to play and pause, and the controls may fade while you play. */
  function letGo() {
    if (el.contains(document.activeElement)) document.activeElement.blur();
  }
  function hide(now = false) {
    clearTimeout(timer);
    timer = 0;
    if (!shown || ((pinned || held) && !now)) return;
    if (!now && (dragging || menuUp())) return care(LEAVE_MS);
    shown = used = false;
    firm(false);
    if (pinned) setPinned(false);
    called = held = false;
    el.classList.remove('on');
    el.setAttribute('aria-hidden', 'true');
    letGo();
    path.t = -1e9;
    on.changed();
  }
  /** Opens on this page, if given, and waits for you to come (the gear, Go to). hold: stays while you tune (U). */
  function open(page = '', hold = false) {
    if (hold) held = !pinned;
    else called = !pinned && !held;
    used = true;
    rolled = on.rolling();
    if (page) pages.show(page);
    if (!shown) show();
    firm(true);
    care(CALLED_MS);
  }
  /** Opens and stays, on this page if given. */
  function pin(page = '') {
    open(page);
    setPinned(true);
  }
  /** Fades away this long from now, unless something keeps it. */
  function care(ms) {
    clearTimeout(timer);
    timer = shown && !pinned && !held && !inside() ? setTimeout(hide, called ? CALLED_MS : ms) : 0;
  }
  const inside = () => !!box && path.x > box.left - NEAR && path.x < box.right + NEAR + 40 && path.y > box.top - NEAR && path.y < box.bottom + NEAR;
  const menuUp = () => !!document.querySelector('.menu[role="menu"]'); // (one of its buttons opened a list)
  /** The mouse left the window (a second screen, another app): it isn't on the menu any more. */
  function gone() {
    if (dragging || document.pointerLockElement) return;
    path.x = path.y = -1e5;
    path.t = -1e9;
    if (!shown || pinned || held) return;
    if (!called) firm(false);
    if (!timer) care(LEAVE_MS);
  }
  document.documentElement.addEventListener('mouseleave', gone);
  window.addEventListener('blur', gone);
  window.addEventListener('menu-close', () => care(LEAVE_MS));

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || dragging || document.pointerLockElement) return;
    if (pinned || held) return void movePath(path, e.clientX, e.clientY, e.timeStamp || performance.now());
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
        called = false; // you're there: from now on it goes when you go
        firm(true);
      } else if (menuUp()) {
        if (!timer) care(LEAVE_MS);
      } else if (called) {
        if (!timer) care(CALLED_MS);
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
    path.t = -1e9;
    if (!shown) return;
    if (el.contains(e.target)) {
      // (a finger has no moves to go by)
      path.x = e.clientX;
      path.y = e.clientY;
      used = true;
      called = false;
      care(LEAVE_MS);
    } else if (!pinned && !on.gear.contains(e.target) && !(e.target.closest && e.target.closest('.menu'))) hide(true);
  }, true);
  // a focused button here must not swallow the highway's Space
  el.addEventListener('click', letGo);

  return {
    el,
    pages,
    get shown() { return shown; },
    get pinned() { return pinned; },
    get held() { return held; },
    /** Open on purpose, so the controls stay with it: pinned, for the tuner, or waiting for you to come. */
    get kept() { return shown && (pinned || held || called); },
    /** You opened it or used it (not one that only came up as the mouse went by): the gear and Esc close it. */
    get used() { return shown && (used || solid); },
    show, // tests
    hide,
    open,
    pin,
    /** The gear: open it, or put it away. */
    press: () => (shown && used ? hide(true) : open()),
    /** Every frame while the highway is open: nothing to do while it's away. */
    frame() {
      if (!shown) return;
      if (!pinned && !dragging && !on.allowed(false)) return hide(true);
      const roll = on.rolling();
      if (held && roll && !rolled) return hide(true); // you're tuned, off you go
      rolled = roll;
      pages.frame();
    },
  };
}
