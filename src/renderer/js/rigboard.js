/**
 * The rig laid out the way a real one is, seen from where you stand (4.72, before that in gearbench.js).
 *
 * Your guitar is on the right and the sound runs right to left, because a pedal's input is on its right:
 *   guitar → pedals on their board → the amp on its cabinet (out to the amp's loop and back) →
 *   the mic in front of the cabinet → the rack in its case → your speakers.
 * The groups are numbered in that order, for people who have never wired a rig.
 *
 * Everything clicks into a place of its own: every pedal's jacks sit at one height, joined by the same short
 * patch lead; rack units are stacked; the long runs lie side by side along the floor. A cable's colour says
 * what it carries: brass your guitar, blue the amp's loop, black from the mic on.
 *
 * Dragging a piece shows the place it will land in while the others make room, and it clicks in when you let
 * go. It can't be left standing crooked (it used to stay wherever it was nudged).
 *
 * rigBoard(tone, o):
 *   o.selected: index into orderedGear(tone); o.onPick(i), o.onBypass(i),
 *   o.onMove(i, steps) (steps > 0 = later in the chain; the amp counts as one), o.max { pre, post, rack }
 *   o.fresh: indexes that aren't in the saved tone (they wear a New tag)
 *   o.onTidy(): offered when a piece stands somewhere odd (rigorder.js knows)
 */
import { h, icon } from './ui.js';
import { gearName } from './gearspec.js';
import { gearPhotoInfo } from './gear-photos.js';
import { gearThumb } from './gearbench.js';
import { orderedGear } from './tonelib.js';
import { hasLoopSwitchGear } from './loopswitch.js';
import { outOfPlace, whyHere, placeWord } from './rigorder.js';
import { myInstrument, pickInstrument } from './myguitar.js';

const HINT_KEY = 'stagehand.rigDragHint';
// the speakers and the mic (tools/gear/rig-props): how wide each is for its height, and where its cable goes in
const PROPS = {
  monitor: { file: 'art/rig/monitor.avif', ar: 0.6478, jack: [0.985, 0.74] },
  mic: { file: 'art/rig/mic.avif', ar: 0.7565, jack: [0.012, 0.092] },
};
const still = () => {
  try {
    return document.documentElement.dataset.calm === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (_) {
    return false;
  }
};

// a pedal isn't always as wide as its picture (some are round, some are cats): where its sides are at a height
const EDGES = new Map(); // picture address → one [left, right] for each of 24 heights, as shares of its width
function edgesOf(img) {
  const src = img.currentSrc || img.src;
  if (EDGES.has(src)) return EDGES.get(src);
  let rows = null;
  try {
    const W = 64, H = 24, c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    rows = Array.from({ length: H }, (_, y) => {
      let l = -1, r = -1;
      for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 120) (l < 0 && (l = x), (r = x));
      return l < 0 ? [0, 1] : [l / W, (r + 1) / W];
    });
  } catch (_) { /* no picture to look at: the sides of the box do */ }
  EDGES.set(src, rows);
  return rows;
}

let landing = null; // the piece just dropped: it slides from your hand into its place on the redrawn board
// boards you've said are fine as they are: it keeps your word (the last 80)
const HUSH_KEY = 'stagehand.rigMyWay';
const hushed = new Set((() => { try { return JSON.parse(localStorage.getItem(HUSH_KEY) || '[]'); } catch { return []; } })());
const hush = (setup) => {
  hushed.add(setup);
  try { localStorage.setItem(HUSH_KEY, JSON.stringify([...hushed].slice(-80))); } catch { /* private mode */ }
};
const setupOf = (tone) => JSON.stringify(((tone && tone.gear) || []).map((g) => [g.slot, g.key]));

/** The line under a picked piece's name: it's in its place and why, or (your call) where it usually goes, one press away. */
export function placeLine(tone, g, onFix) {
  const w = placeWord(tone, g);
  if (!w || !w.text) return null;
  const mine = w.state === 'odd' && hushed.has(setupOf(tone));
  const el = h(`p.rb-word.${w.state}`, null, h('i', { html: icon(w.state === 'odd' && !mine ? 'info' : 'check') }), h('span', { text: mine ? `Your way. Usually: ${w.text}` : w.text }));
  if (w.state === 'odd' && onFix) {
    const b = h('button', { type: 'button', text: 'Put it there' });
    b.onclick = onFix;
    el.append(b);
  }
  return el;
}

export function rigBoard(tone, { selected = -1, onPick, onBypass, onMove, onTidy, max = {}, kind = 'guitar', fresh = null } = {}) {
  const gear = orderedGear(tone);
  const board = h('div.rb', { role: 'list', 'aria-label': `Your rig, in signal order: your ${kind} is on the right` });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'rb-cables');
  svg.setAttribute('aria-hidden', 'true');
  const under = h('div.rb-under', { 'aria-hidden': 'true' }); // the boards and the case the gear stands on
  const deco = h('div.rb-deco', { 'aria-hidden': 'true' });
  const idx = (slot) => gear.map((g, i) => (g.slot === slot ? i : -1)).filter((i) => i >= 0);
  let pre = idx('pre'), post = idx('post'), racks = idx('rack'); // (they change while you drag, to show the new order)
  const ampI = idx('amp')[0] ?? -1, cabI = idx('cab')[0] ?? -1;
  const short = (key) => gearName(key).replace(/\s*\((Dynamic|Condenser|Ribbon|Tube)[^)]*\)/i, '');
  const prop = (name) => h('img', { src: PROPS[name].file, alt: '', draggable: false, decoding: 'async' });

  // ---- your instrument, the speakers, the mic
  const inst = kind === 'bass' ? 'bass' : 'guitar';
  let mine = myInstrument(inst); // the one you picked: { file, ar, jack, name }
  const minePic = h('img', { src: mine.file, alt: '', draggable: false, decoding: 'async' });
  const jackIn = h('button.rb-jack.in', { type: 'button', title: `Your ${inst}: click to pick the one that looks like yours`, 'aria-label': `Your ${inst}: ${mine.name}. Click to pick another` }, h('span.rb-jack-ico', null, minePic), h('span.rb-tag', { html: `<i>Your </i><span>${inst}</span>${icon('chevron')}` }));
  jackIn.onclick = () => pickInstrument(inst, jackIn, (it) => {
    mine = it;
    minePic.src = it.file;
    redraw();
  });
  const jackOut = h('div.rb-jack.out', { title: 'Out to your speakers or headphones' }, h('span.rb-jack-ico', null, prop('monitor')), h('span.rb-tag', { html: '<i>Your </i><span>speakers</span>' }));
  const mic = cabI >= 0 ? h('button.rb-mic', { type: 'button', tabindex: '-1', 'aria-hidden': 'true', title: 'The mic that hears your cabinet: click to move it or swap it' }, prop('mic')) : null;
  if (mic) mic.onclick = () => onPick && onPick(cabI);

  // ---- the pieces
  const P = new Map(); // gear index → { el, art, pic, foot, g, i, w, h, x, y (its place), px, py (where it is drawn) }
  const aspect = (g, pic) => {
    const ph = gearPhotoInfo(g.key);
    if (ph && ph.width && ph.height) return ph.width / ph.height;
    const v = pic && pic.querySelector && pic.querySelector('svg'), b = v && v.viewBox && v.viewBox.baseVal;
    if (b && b.width && b.height) return b.width / b.height;
    return g.slot === 'amp' ? 2.4 : g.slot === 'cab' ? 1.25 : g.slot === 'rack' ? 3 : 0.62;
  };
  gear.forEach((g, i) => {
    const el = h(`div.rb-piece.${g.slot}${g.bypass ? '.off' : ''}${i === selected ? '.sel' : ''}`, { role: 'listitem', 'data-i': String(i) });
    const pic = gearThumb(g.key, g.slot, { full: g.slot === 'amp' || g.slot === 'cab' });
    const canMove = g.slot === 'pre' || g.slot === 'post' || g.slot === 'rack';
    const art = h('button.rb-art', { type: 'button', title: `${short(g.key)}${g.bypass ? ' (off)' : ''}: click for its knobs${canMove ? ', drag to move it' : ''}`, 'aria-pressed': String(i === selected) }, pic);
    const foot = h('div.rb-foot');
    if (canMove) {
      const sw = h('button.rb-switch', { type: 'button', title: g.bypass ? 'Off: click to turn it on' : 'On: click to switch it off', 'aria-label': `${short(g.key)} on or off`, 'aria-pressed': String(!g.bypass) }, h('span.rb-led'));
      sw.onclick = (e) => (e.stopPropagation(), onBypass && onBypass(i));
      foot.append(sw);
    }
    foot.append(h('span.rb-tape', { text: short(g.key), title: short(g.key) }));
    el.append(art, foot);
    if (fresh && fresh.has(i)) el.append(h('span.rb-new', { text: 'New', title: 'Not in the saved tone' }));
    // 4.35: which Loop switcher loop it is in
    if (hasLoopSwitchGear(tone) && (g.loop === 'A' || g.loop === 'B')) el.append(h(`span.rb-loopbadge.${g.loop}`, { text: g.loop, title: `Plays in loop ${g.loop} only` }));
    const n = { el, art, pic, foot, g, i, canMove, w: 0, h: 0, x: 0, y: 0, px: NaN, py: NaN };
    P.set(i, n);
    if (pic.tagName === 'IMG' && canMove) {
      if (pic.complete && pic.naturalWidth) edgesOf(pic);
      else pic.addEventListener('load', () => edgesOf(pic) && draw(), { once: true });
    }
    board.append(el);
    drag(n);
  });
  const noAmp = ampI < 0 ? h('div.rb-empty.amp', { text: 'No amp yet: pick one from the gear wall' }) : null;
  const noCab = cabI < 0 ? h('div.rb-empty.cab', { text: 'No cabinet' }) : null;
  if (noAmp) board.append(noAmp);
  if (noCab) board.append(noCab);
  board.prepend(under);
  board.append(jackIn, jackOut, deco, svg);
  if (mic) board.append(mic);

  // ---- the furniture: the numbered tape on each group, the tone's sticker
  const TAPES = { pre: ['Before the amp', 'main'], stack: ['Amp', 'main'], post: ['In the amp’s loop', 'loop'], rack: ['Rack, after the mic', 'line'] };
  const tapes = {}, decks = {};
  for (const k of ['pre', 'post', 'rack']) under.append((decks[k] = h(`div.rb-deck.${k}`)));
  const ghost = h('div.rb-ghost', { hidden: true });
  under.append(ghost);
  for (const k of Object.keys(TAPES)) deco.append((tapes[k] = h(`span.rb-gaffer.${TAPES[k][1]}`, null, h('b'), h('span', { text: TAPES[k][0] }))));
  const numberTapes = () => {
    let n = 1;
    for (const k of Object.keys(TAPES)) {
      const on = k === 'stack' || { pre, post, rack: racks }[k].length > 0;
      tapes[k].hidden = !on;
      if (on) tapes[k].firstChild.textContent = String(n++);
      if (decks[k]) decks[k].hidden = !on;
    }
  };
  const sticker = h('span.rb-sticker', null, h('b', { text: (tone && tone.name) || 'New tone' }));
  deco.append(sticker);

  // ---- a word over the pedals: something stands in an odd place, or (once) that gear can be dragged
  let note = null;
  const setup = setupOf({ gear });
  const odd = onTidy && !hushed.has(setup) ? outOfPlace(tone) : [];
  const hintSeen = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return true; } };
  if (odd.length) {
    const go = h('button.rb-tidy-go', { type: 'button', html: `${icon('check')}<span>${odd.length > 1 ? 'Put them in order' : 'Put it there'}</span>` });
    go.onclick = () => onTidy();
    const no = h('button.rb-tidy-no', { type: 'button', title: 'Leave it: I want it like this', 'aria-label': 'Leave it as it is', html: icon('x') });
    no.onclick = () => (hush(setup), note.remove(), (note = null));
    note = h('div.rb-note.tidy', { role: 'status' }, h('p', null, h('b', { text: odd.length > 1 ? `${odd.length} pieces are in odd places.` : `${short(odd[0].key)}: ` }), odd.length > 1 ? '' : whyHere(odd[0].key)), go, no);
    board.append(note);
  } else if (onMove && !hintSeen() && pre.length + post.length + racks.length > 0) {
    note = h('div.rb-note.hint', null, h('p', { text: 'Drag gear to move it. It clicks into place.' }));
    board.append(note);
  }
  const hintDone = () => {
    try { localStorage.setItem(HINT_KEY, '1'); } catch { /* private mode */ }
    if (!note || !note.classList.contains('hint')) return;
    note.remove();
    note = null;
  };

  // ---- where everything stands
  let L = null; // the last layout
  let S = 1; // how much smaller than full size the rig is drawn (cables and plugs follow)
  const set = (el, l, t, w, hh) => Object.assign(el.style, { left: `${Math.round(l)}px`, top: `${Math.round(t)}px`, ...(w === undefined ? {} : { width: `${Math.round(w)}px` }), ...(hh === undefined ? {} : { height: `${Math.round(hh)}px` }) });
  const place = (n) => set(n.el, n.px, n.py);
  const layout = () => {
    const host = board.parentElement;
    const H = (host && host.clientHeight) || board.clientHeight;
    const VW = (host && host.clientWidth) || board.clientWidth;
    if (!H || !VW) return false;
    const TOP = 34, FOOT = 64, PAD = 18, LABEL = 25;
    const U0 = Math.max(120, H - TOP - FOOT);
    const base = TOP + U0; // the floor line every piece stands on
    const N = (list) => list.map((i) => P.get(i));
    const A = P.get(ampI), C = P.get(cabI);
    const dim = (n, w, hh) => {
      n.w = Math.round(w);
      n.h = Math.round(hh);
      n.pic.style.width = `${n.w}px`;
      n.pic.style.height = `${n.h}px`;
    };
    const pedal = (n, U) => {
      const ar = aspect(n.g, n.pic);
      let hh = Math.max(64, Math.min(190, U * 0.52)), w = hh * ar;
      if (w > hh * 1.3) (w = hh * 1.3), (hh = w / ar);
      dim(n, w, hh);
    };
    let U = U0, G, W0, total, stackW, micH, micW, micOut, instH, monH;
    // a big rig is made a little smaller rather than running off the side of the board
    for (let pass = 0; pass < 8; pass++) {
      S = Math.max(0.55, Math.min(1, U / U0 + 0.1));
      if (A) {
        const ar = aspect(A.g, A.pic), cap = C || noCab ? U * 0.43 : U * 0.8;
        let w = Math.max(110, Math.min(330, U * 1.1)), hh = w / ar;
        if (hh > cap) (hh = cap), (w = hh * ar);
        dim(A, w, hh);
      }
      if (C) {
        const ar = aspect(C.g, C.pic), cap = Math.max(U * 0.8, (A ? A.w : 220) * 1.08);
        let hh = Math.max(60, U - (A ? A.h : U * 0.3) - 2), w = hh * ar;
        if (w > cap) (w = cap), (hh = w / ar);
        dim(C, w, hh);
      }
      for (const n of N([...pre, ...post])) pedal(n, U);
      // the rack: all its units one width, stacked, each with its name under it
      if (racks.length) {
        const tall = N(racks).reduce((a, n) => a + 1 / aspect(n.g, n.pic), 0);
        const rw = Math.max(96, Math.min(230, U * 0.85, (U * 0.94 - racks.length * LABEL) / tall));
        for (const n of N(racks)) dim(n, rw, rw / aspect(n.g, n.pic));
      }
      stackW = Math.max(A ? A.w : 230, C ? C.w : 210);
      instH = U * 0.96;
      monH = Math.max(76, U * 0.44);
      micH = C ? Math.max(48, (C.h * 0.5) / 0.9) : 0;
      micW = micH * PROPS.mic.ar;
      micOut = C ? Math.max(0, micW * 0.72 - (stackW - C.w) / 2) : 0;
      G = { gap: Math.round(38 * S), edge: Math.round(26 * S), out: 44 * S, rack: (post.length ? 56 : 46) * S, post: 62 * S, stack: 66 * S, pre: 40 * S };
      const wide = (list) => (list.length ? N(list).reduce((a, n) => a + n.w, 0) + G.gap * (list.length - 1) + G.edge * 2 : 0);
      W0 = { out: monH * PROPS.monitor.ar, rack: racks.length ? P.get(racks[0]).w + 36 * S : 0, post: wide(post), stack: stackW + micOut, pre: wide(pre), in: instH * mine.ar };
      // a group's gap is the room to its right, where its cables go up and down
      total = Object.keys(W0).reduce((a, k) => a + (W0[k] ? W0[k] + (G[k] || 0) : 0), 0);
      if (total <= VW - PAD * 2 || U <= U0 * 0.4) break;
      U = Math.max(U0 * 0.4, U * Math.max(0.5, ((VW - PAD * 2) / total) * 0.985));
    }
    board.style.setProperty('--cable', S.toFixed(3));
    const W = Math.max(VW, total + PAD * 2);
    board.style.width = `${W}px`;
    board.style.height = `${H}px`;
    const at = {};
    let x = (W - total) / 2;
    for (const k of Object.keys(W0)) {
      if (!W0[k]) continue;
      at[k] = { l: x, r: x + W0[k], w: W0[k] };
      x += W0[k] + (G[k] || 0);
    }
    // pedals: left to right on screen is last to first; one height for all their jacks
    const peds = N([...pre, ...post]);
    const jackUp = peds.length ? Math.min(...peds.map((n) => n.h)) * 0.55 : 0;
    for (const [k, list] of [['pre', pre], ['post', post]]) {
      if (!list.length) continue;
      let px = at[k].l + G.edge;
      for (const n of N(list).reverse()) {
        n.x = px;
        n.y = base - n.h;
        px += n.w + G.gap;
      }
      const tall = Math.max(...N(list).map((n) => n.h));
      at[k].t = base - tall - 14 * S;
      set(decks[k], at[k].l, at[k].t, at[k].w, base + 32 - at[k].t);
    }
    if (racks.length) {
      let y = base - racks.length * LABEL - N(racks).reduce((a, n) => a + n.h, 0) + 4;
      at.rack.t = y - 12;
      for (const n of N(racks)) {
        n.x = at.rack.l + 18 * S;
        n.y = y;
        y += n.h + LABEL;
      }
      set(decks.rack, at.rack.l, at.rack.t, at.rack.w, base + 8 - at.rack.t);
    }
    const sx = at.stack.l + micOut;
    if (C) {
      C.x = sx + (stackW - C.w) / 2;
      C.y = base - C.h;
      set(mic, C.x - micW * 0.72, base + 3 - micH, micW, micH);
    }
    const cabTop = C ? C.y : base - (noCab ? U * 0.34 + 4 : 0);
    if (A) {
      A.x = sx + (stackW - A.w) / 2;
      A.y = cabTop - A.h - 2;
    }
    if (noCab) set(noCab, sx, base - U * 0.34, stackW, U * 0.34);
    if (noAmp) set(noAmp, sx, cabTop - U * 0.3 - 4, stackW, U * 0.3);
    for (const n of P.values()) {
      const tape = n.foot.querySelector('.rb-tape');
      const s = n.g.slot, room = s === 'pre' || s === 'post' ? n.w + G.gap - 25 : s === 'rack' ? n.w - 12 : n.w + 40;
      tape.style.maxWidth = `${Math.max(44, room)}px`;
    }
    set(jackIn, at.in.l, base + 5 - instH, at.in.w, instH);
    jackIn.classList.toggle('slim', at.in.w < 36); // (the word would lie over the last pedal's name)
    set(jackOut, at.out.l, base + 5 - monH, at.out.w, monH);
    board.classList.toggle('tight', at.in.w < 92);
    numberTapes();
    for (const k of ['pre', 'post', 'rack']) if (at[k]) set(tapes[k], at[k].l + at[k].w / 2, Math.max(4, at[k].t - 13));
    set(tapes.stack, sx + stackW / 2, Math.max(4, (A ? A.y : cabTop - U * 0.3) - 27));
    set(sticker, 8, 4);
    const high = racks.length ? at.rack : null;
    sticker.hidden = (A ? A.x : sx) < 176 || (!!high && high.t < 108 && high.l + high.w / 2 < 280); // (a full board has no room for it)
    if (note) {
      const k = at.pre ? 'pre' : at.post ? 'post' : 'rack';
      const nw = Math.min(320, Math.max(236, at[k].w));
      set(note, Math.max(8, Math.min(W - nw - 8, at[k].l + at[k].w / 2 - nw / 2)), 0, nw);
      note.style.top = `${Math.max(6, at[k].t - 26 - note.offsetHeight)}px`;
    }
    L = { base, W, H, at, sx, stackR: sx + stackW, jy: base - jackUp, runA: base + 43, runB: base + 54 };
    return true;
  };

  // ---- the cables
  const f = (v) => v.toFixed(1);
  // where a cable plugs in: pedals and rack units take it on the right and send from the left
  const port = (i, which) => {
    const n = P.get(i), s = n.g.slot, l = n.px, t = n.py, r = l + n.w;
    if (s === 'amp') {
      if (which === 'in') return { x: r - 2, y: t + n.h * 0.5, d: 1 };
      if (which === 'send') return { x: l + 2, y: t + n.h * 0.34, d: -1 };
      if (which === 'return') return { x: l + 2, y: t + n.h * 0.7, d: -1 };
      return { x: r - 2, y: t + n.h * 0.86, d: 1 }; // speaker out
    }
    if (s === 'cab') return { x: r - 2, y: t + n.h * 0.2, d: 1 };
    if (s === 'rack') return which === 'in' ? { x: r - 1, y: t + n.h * 0.5, d: 1 } : { x: l + 1, y: t + n.h * 0.5, d: -1 };
    const y = Math.max(t + n.h * 0.2, Math.min(t + n.h * 0.8, L.jy + (n.py - n.y)));
    const rows = n.pic.tagName === 'IMG' && n.pic.complete && n.pic.naturalWidth ? edgesOf(n.pic) : null;
    const e = rows ? rows[Math.max(0, Math.min(23, Math.floor(((y - t) / n.h) * 24)))] : [0, 1];
    return which === 'in' ? { x: l + e[1] * n.w - 1, y, d: 1, sock: 1 } : { x: l + e[0] * n.w + 1, y, d: -1, sock: 1 };
  };
  // a run of straight pieces with round corners
  const way = (pts, R = 15 * S) => {
    let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
    for (let k = 1; k < pts.length - 1; k++) {
      const [px, py] = pts[k - 1], [cx, cy] = pts[k], [nx, ny] = pts[k + 1];
      const l1 = Math.hypot(cx - px, cy - py) || 1, l2 = Math.hypot(nx - cx, ny - cy) || 1;
      const r = Math.min(R, l1 / 2, l2 / 2);
      d += ` L${f(cx - ((cx - px) / l1) * r)},${f(cy - ((cy - py) / l1) * r)} Q${f(cx)},${f(cy)} ${f(cx + ((nx - cx) / l2) * r)},${f(cy + ((ny - cy) / l2) * r)}`;
    }
    const e = pts[pts.length - 1];
    return `${d} L${f(e[0])},${f(e[1])}`;
  };
  // out of one jack sideways, along `via` ([x, y] corners), and sideways into the other
  const lead = (a, b, via, o = {}) => ({ d: way([[a.x, a.y], ...via, [b.x, b.y]], o.r), a, b, ...o });
  // the patch lead between two neighbours: flat round plugs, and the cable in a neat U between them
  const patch = (a, b, drop = 30 * S) => {
    const ax = a.x + a.d * 8 * S, bx = b.x + b.d * 8 * S;
    const low = Math.max(a.y, b.y) + drop;
    return { d: way([[ax, a.y], [ax, low], [bx, low], [bx, b.y]], Math.max(4, Math.abs(ax - bx) / 2)), a, b, cake: true };
  };
  const plug = (p, u) => {
    const e = p.x + u * 15 * S, c = p.x + u * 10 * S;
    return `<line class="rb-plug" x1="${f(p.x)}" y1="${f(p.y)}" x2="${f(e)}" y2="${f(p.y)}"/><line class="rb-plug-hi" x1="${f(p.x)}" y1="${f(p.y - 1)}" x2="${f(c)}" y2="${f(p.y - 1)}"/><line class="rb-collar" x1="${f(c)}" y1="${f(p.y)}" x2="${f(e)}" y2="${f(p.y)}"/>`;
  };
  const cake = (p) => {
    const x = p.x + p.d * 8 * S;
    return `<line class="rb-plug-neck" x1="${f(p.x)}" y1="${f(p.y)}" x2="${f(x)}" y2="${f(p.y)}"/><circle class="rb-cake" cx="${f(x)}" cy="${f(p.y)}" r="${f(7 * S)}"/><circle class="rb-cake-top" cx="${f(x - 0.6)}" cy="${f(p.y - 0.8)}" r="${f(4.2 * S)}"/>`;
  };
  const sock = (p) => `<rect class="rb-sock" x="${f(p.x - 2.5 * S)}" y="${f(p.y - 6.5 * S)}" width="${f(5 * S)}" height="${f(13 * S)}" rx="${f(1.6 * S)}"/>`;
  function draw() {
    if (!board.isConnected || !L) return;
    svg.setAttribute('viewBox', `0 0 ${L.W} ${L.H}`);
    svg.setAttribute('width', String(L.W));
    svg.setAttribute('height', String(L.H));
    const { at, runA, runB } = L;
    const on = (g, pic, d) => ({ x: g.l + g.w * pic.jack[0], y: L.base + 5 - (g.w / pic.ar) * (1 - pic.jack[1]), d });
    const IN = on(at.in, mine, 1), OUT = on(at.out, PROPS.monitor, 1);
    const cables = [];
    const add = (c, ...is) => {
      c.off = is.some((i) => i >= 0 && gear[i] && gear[i].bypass);
      cables.push(c);
    };
    const chain = (list) => {
      for (let k = 1; k < list.length; k++) add(patch(port(list[k - 1], 'out'), port(list[k], 'in')), list[k - 1], list[k]);
    };
    const s14 = 14 * S;
    // guitar → pedals → amp. The guitar's lead lies on the floor in front of it
    const gx = L.at.in.r + 3;
    const ampIn = ampI >= 0 ? port(ampI, 'in') : null;
    const upBy = L.stackR + 42 * S; // where cables climb to the amp on its right
    let from = IN, fromI = -1;
    if (pre.length) {
      const p = port(pre[0], 'in');
      const lx = at.pre.r + s14;
      add(lead(IN, p, [[gx, IN.y], [gx, runA], [lx, runA], [lx, p.y]]), pre[0]);
      chain(pre);
      fromI = pre[pre.length - 1];
      from = port(fromI, 'out');
      if (ampIn) add(lead(from, ampIn, [[at.pre.l - s14, from.y], [at.pre.l - s14, ampIn.y]]), fromI);
    } else if (ampIn) add(lead(IN, ampIn, [[gx, IN.y], [gx, runA], [upBy, runA], [upBy, ampIn.y]]));
    // the loop: out of the amp, through its pedals, and back along the floor
    const loopUp = at.post ? at.post.r + s14 : 0;
    if (post.length) {
      const p = port(post[0], 'in'), q = port(post[post.length - 1], 'out');
      chain(post);
      if (ampIn) {
        const send = port(ampI, 'send'), ret = port(ampI, 'return');
        add(lead(send, p, [[loopUp, send.y], [loopUp, p.y]], { kind: 'loop' }), post[0]);
        add(lead(q, ret, [[at.post.l - s14, q.y], [at.post.l - s14, runA], [loopUp + 15 * S, runA], [loopUp + 15 * S, ret.y]], { kind: 'loop' }), post[post.length - 1]);
      } else {
        add(lead(from, p, pre.length ? [[at.pre.l - s14, from.y], [at.pre.l - s14, runA], [loopUp, runA], [loopUp, p.y]] : [[gx, IN.y], [gx, runA], [loopUp, runA], [loopUp, p.y]]), fromI, post[0]);
        fromI = post[post.length - 1];
        from = q;
      }
    }
    if (ampIn && cabI >= 0) {
      const a = port(ampI, 'spk'), b = port(cabI, 'in'), jx = Math.max(a.x, b.x) + 22 * S;
      add(lead(a, b, [[jx, a.y], [jx, b.y]], { kind: 'fat', r: 20 * S }));
    }
    // the mic (or, with no cabinet, the amp or the last pedal) → the rack → your speakers
    let src, down;
    if (cabI >= 0) {
      const mw = parseFloat(mic.style.width), ml = parseFloat(mic.style.left), mt = parseFloat(mic.style.top);
      src = { x: ml + mw * PROPS.mic.jack[0] + 1, y: mt + (mw / PROPS.mic.ar) * PROPS.mic.jack[1], d: -1 };
      down = src.x - 15 * S;
    } else if (ampIn) {
      src = port(ampI, post.length ? 'return' : 'send');
      if (post.length) src.y += P.get(ampI).h * 0.18;
      down = L.sx - 12 * S;
    } else {
      src = from;
      down = fromI < 0 ? gx : (post.length ? at.post.l : at.pre.l) - s14;
    }
    const line = { kind: 'line' };
    const lastOf = cabI < 0 && !ampIn ? fromI : -1;
    if (racks.length) {
      const p = port(racks[0], 'in'), q = port(racks[racks.length - 1], 'out');
      const cx = at.rack.r + s14;
      const mx0 = (src.x + p.x) / 2;
      add(lead(src, p, src.x - p.x < 120 * S ? [[mx0, src.y], [mx0, p.y]] : [[down, src.y], [down, runB], [cx, runB], [cx, p.y]], line), lastOf, racks[0]);
      for (let k = 1; k < racks.length; k++) {
        const a = port(racks[k - 1], 'out'), b = port(racks[k], 'out'), jx = a.x - 17 * S;
        add(lead({ ...a, y: a.y + 5 * S }, { ...b, y: b.y - 5 * S }, [[jx, a.y + 5 * S], [jx, b.y - 5 * S]], { ...line, r: 9 * S }), racks[k - 1], racks[k]);
      }
      if (racks.length > 1) q.y += 6 * S;
      const mx = at.rack.l - s14;
      add(lead(q, OUT, [[mx, q.y], [mx, OUT.y]], line), racks[racks.length - 1]);
    } else {
      const cx = at.out.r + s14, near = src.x - OUT.x < 110 * S;
      const via = near ? [[(src.x + OUT.x) / 2, src.y], [(src.x + OUT.x) / 2, OUT.y]] : [[down, src.y], [down, runB], [cx, runB], [cx, OUT.y]];
      add(lead(src, OUT, via, line), lastOf);
    }
    let paths = '', plugs = '', glow = '';
    cables.forEach((c, k) => {
      const cls = `${c.off ? ' off' : ''}${c.kind ? ` ${c.kind}` : ''}`;
      paths += `<path class="rb-shadow${cls}" d="${c.d}" transform="translate(1.5 3)"/><path class="rb-braid${cls}" d="${c.d}"/><path class="rb-weave${cls}" d="${c.d}"/><path class="rb-sheen${cls}" d="${c.d}"/>`;
      glow += `<path class="rb-pulse${cls}" pathLength="100" d="${c.d}" style="animation-delay:${(-0.18 * k).toFixed(2)}s"/>`;
      plugs += (c.a.sock ? sock(c.a) : '') + (c.b.sock ? sock(c.b) : '') + (c.cake ? cake(c.a) + cake(c.b) : plug(c.a, c.a.d) + plug(c.b, c.b.d));
    });
    svg.innerHTML = `<g class="rb-wires">${paths}</g><g class="rb-glow">${glow}</g><g class="rb-plugs">${plugs}</g>`;
  }

  // ---- moving: pieces glide to their places, the cables with them
  let gliding = 0, held = null, onRest = null;
  const glide = (then = null) => {
    if (then) onRest = then;
    if (gliding) return;
    let last = 0;
    const step = (now = 0) => {
      gliding = 0;
      if (!board.isConnected) return;
      const pull = 1 - 0.68 ** (now && last ? Math.min(6, (now - last) / 16.7) : 1); // as quick on any screen
      last = now;
      let busy = false;
      for (const n of P.values()) {
        if (n === held) continue;
        const dx = n.x - n.px, dy = n.y - n.py;
        const rest = still() || Math.hypot(dx, dy) < 0.7;
        n.px = rest ? n.x : n.px + dx * pull;
        n.py = rest ? n.y : n.py + dy * pull;
        if (!rest) busy = true;
        place(n);
      }
      draw();
      if (busy) gliding = requestAnimationFrame(step);
      else if (onRest && !held) (then = onRest, (onRest = null), then());
    };
    step();
  };
  // it's in: a small clunk, and a spark at each jack
  const clickIn = (n) => {
    if (still() || !n.canMove) return;
    n.art.animate([{ transform: 'translateY(-3px) scale(1.02)' }, { transform: 'translateY(1.5px)', offset: 0.55 }, { transform: 'none' }], { duration: 190, easing: 'ease-out' });
    for (const which of ['in', 'out']) {
      const p = port(n.i, which), s = h('i.rb-spark');
      set(s, p.x + p.d * 4 * S, p.y);
      deco.append(s);
      setTimeout(() => s.remove(), 460);
    }
  };

  // ---- dragging a piece past its neighbours (one piece at a time)
  let dragging = false;
  function drag(n) {
    n.art.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || dragging || !n.canMove || !L) return;
      dragging = true;
      n.art.setPointerCapture(e.pointerId); // from the press on, or a quick flick leaves it behind
      const x0 = e.clientX, y0 = e.clientY, px0 = n.px, py0 = n.py, sc0 = board.parentElement ? board.parentElement.scrollLeft : 0;
      const isRack = n.g.slot === 'rack', home = n.g.slot;
      const was = { pre: pre.slice(), post: post.slice(), racks: racks.slice() };
      // the row it can move along, and where its neighbours stood when you picked it up
      const row = isRack ? was.racks : ampI >= 0 ? [...was.pre, ampI, ...was.post] : was[home];
      const me = row.indexOf(n.i);
      const mid = row.map((i) => (isRack ? P.get(i).y + P.get(i).h / 2 : P.get(i).x + P.get(i).w / 2));
      let moved = false, done = false, k = 0;
      const steps = () => {
        const c = isRack ? n.py + n.h / 2 : n.px + n.w / 2, later = (a, b) => (isRack ? a > b : a < b);
        let s = 0;
        while (me + s + 1 < row.length && later(c, mid[me + s + 1])) s++;
        if (!s) while (me + s - 1 >= 0 && later(mid[me + s - 1], c)) s--;
        // a full row takes no more: it stops at the amp
        if (!isRack && ampI >= 0) {
          const a = row.indexOf(ampI), to = me < a && me + s >= a ? 'post' : me > a && me + s <= a ? 'pre' : home;
          if (to !== home && was[to].length >= (max[to] ?? 99)) s = me < a ? a - 1 - me : a + 1 - me;
        }
        return s;
      };
      const show = (s) => {
        const r = row.slice();
        r.splice(me, 1);
        r.splice(me + s, 0, n.i);
        if (isRack) racks = r;
        else if (ampI >= 0) (pre = r.slice(0, r.indexOf(ampI))), (post = r.slice(r.indexOf(ampI) + 1));
        else if (home === 'pre') pre = r;
        else post = r;
        layout();
        ghost.hidden = false;
        set(ghost, n.x - 4, n.y - 4, n.w + 8, n.h + 8);
        glide();
      };
      const move = (ev) => {
        if (done) return;
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        if (!moved) {
          moved = true;
          n.el.classList.add('dragging');
          held = n;
          hintDone();
          show(0);
        }
        n.px = px0 + dx + ((board.parentElement ? board.parentElement.scrollLeft : 0) - sc0);
        n.py = Math.max(4, Math.min(L.base - n.h + 12, py0 + dy));
        place(n);
        const s = steps();
        if (s !== k) show((k = s));
        else draw();
      };
      const up = (ev) => {
        if (done) return;
        done = true;
        dragging = false;
        n.art.removeEventListener('pointermove', move);
        n.art.removeEventListener('pointerup', up);
        n.art.removeEventListener('pointercancel', up);
        if (!moved) return;
        n.el.classList.remove('dragging');
        held = null;
        ghost.hidden = true;
        // the click that follows a drag isn't a pick
        const eat = (c) => (c.stopImmediatePropagation(), c.preventDefault());
        n.art.addEventListener('click', eat, { capture: true, once: true });
        setTimeout(() => n.art.removeEventListener('click', eat, { capture: true }), 80);
        if (k && ev.type !== 'pointercancel' && onMove) {
          landing = { key: n.g.key, px: n.px, py: n.py, t: performance.now() };
          return void onMove(n.i, k);
        }
        ({ pre, post, racks } = was);
        layout();
        glide(() => clickIn(n));
      };
      n.art.addEventListener('pointermove', move);
      n.art.addEventListener('pointerup', up);
      n.art.addEventListener('pointercancel', up);
    });
    n.art.addEventListener('click', () => onPick && onPick(n.i));
    // keyboard: Alt + arrows move a piece along the chain (rack units up and down too)
    n.art.addEventListener('keydown', (e) => {
      if (!e.altKey || !n.canMove) return;
      const k = e.key === 'ArrowLeft' || (n.g.slot === 'rack' && e.key === 'ArrowDown') ? 1 : e.key === 'ArrowRight' || (n.g.slot === 'rack' && e.key === 'ArrowUp') ? -1 : 0;
      if (!k) return;
      e.preventDefault();
      landing = { key: n.g.key, px: n.px, py: n.py, t: performance.now() };
      onMove && onMove(n.i, k);
    });
  }

  let first = true;
  const redraw = () => {
    if (held || !layout()) return;
    for (const n of P.values()) (n.px = n.x), (n.py = n.y);
    const drop = first && landing && performance.now() - landing.t < 1500 ? P.get(selected) : null;
    first = false;
    if (drop && drop.g.key === landing.key) {
      (drop.px = landing.px), (drop.py = landing.py);
      landing = null;
      return glide(() => clickIn(drop));
    }
    for (const n of P.values()) place(n);
    draw();
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(redraw));
  ro.observe(board);
  let hostSeen = null;
  const watchHost = () => {
    if (board.parentElement && board.parentElement !== hostSeen) ro.observe((hostSeen = board.parentElement));
  };
  requestAnimationFrame(() => (watchHost(), redraw()));
  board.redraw = redraw;
  /** where piece i stands on the board (its middle), for stickers and stamps */
  board.where = (i) => {
    const n = P.get(i);
    return n ? { x: n.x + n.w / 2, y: n.y + n.h / 2, w: n.w, h: n.h } : null;
  };
  board.setName = (name) => (sticker.firstChild.textContent = name || 'New tone');
  /** 0..1: how loud you're playing; the pulse fades out when you stop. */
  board.setLevel = (x) => {
    const s = Math.max(0, Math.min(1, x));
    board.style.setProperty('--sig', s.toFixed(3));
    board.classList.toggle('live', s > 0.02);
  };
  board.dispose = () => ro.disconnect();
  return board;
}
