/**
 * Setting up your drums: a drawn kit seen from the stool. Each piece lights as
 * you hit it; click one (or walk through them all) to teach Stagehand your pads.
 */
import { h } from './ui.js';
import { kitInput } from './kitinput.js';
import { PIECES, pieceOf } from './kitpieces.js';
import { drumSound } from './drumsound.js';

const WALK = ['kick', 'snare', 'hat', 'tom1', 'tom2', 'floor', 'crash', 'ride'];
const FLOOR = 592; // where the stands stand, in the drawing's own units

/* ------------------------------------------------------------- the drawing -- */

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function mix(a, b, t) {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
const oval = (cx, cy, rx, ry, more = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${more}/>`;
const line = (d, w, color = 'url(#ks-chrome)') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** The colours that belong to one piece. */
function paints(p, n) {
  const c = p.hex;
  const metal = mix(c, '#d9b25a', 0.55);
  return `
  <linearGradient id="ks-shell-${n}-${p.id}" x1="0" x2="1">
    <stop offset="0" stop-color="${mix(c, '#000000', 0.72)}"/><stop offset=".22" stop-color="${mix(c, '#000000', 0.22)}"/>
    <stop offset=".34" stop-color="${mix(c, '#ffffff', 0.3)}"/><stop offset=".5" stop-color="${mix(c, '#000000', 0.18)}"/>
    <stop offset="1" stop-color="${mix(c, '#000000', 0.76)}"/>
  </linearGradient>
  <radialGradient id="ks-metal-${n}-${p.id}" cx=".42" cy=".36" r=".72">
    <stop offset="0" stop-color="${mix(metal, '#ffffff', 0.55)}"/><stop offset=".45" stop-color="${metal}"/>
    <stop offset="1" stop-color="${mix(metal, '#1a1205', 0.55)}"/>
  </radialGradient>
  <radialGradient id="ks-glow-${n}-${p.id}">
    <stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset=".55" stop-color="${c}" stop-opacity=".5"/><stop offset="1" stop-color="${c}" stop-opacity="0"/>
  </radialGradient>`;
}

/** A drum seen from above and a little in front: shell, lugs, hoops and head. */
function drum(p, n, { cx, cy, rx, ry, depth }) {
  const under = cy + depth;
  const shell = `M${cx - rx} ${cy}V${under}A${rx} ${ry} 0 0 0 ${cx + rx} ${under}V${cy}Z`;
  const lugs = [-0.78, -0.34, 0.18, 0.66]
    .map((t) => {
      const x = cx + rx * t;
      const y = cy + ry * Math.sqrt(1 - t * t);
      const w = 9 * Math.sqrt(1 - t * t * 0.6);
      return `<rect x="${x - w / 2}" y="${y + depth * 0.16}" width="${w}" height="${depth * 0.6}" rx="3" fill="url(#ks-chrome)" opacity=".9"/>${line(`M${x} ${y + 4}V${y + depth - 4}`, 2, '#d7dde2')}`;
    })
    .join('');
  return `
    ${oval(cx, under + ry * 0.55, rx * 1.05, ry * 0.8, 'fill="#000" opacity=".4" filter="url(#ks-soft)"')}
    <path d="${shell}" fill="url(#ks-shell-${n}-${p.id})"/>
    ${lugs}
    ${line(`M${cx - rx} ${under}A${rx} ${ry} 0 0 0 ${cx + rx} ${under}`, 8)}
    ${oval(cx, cy, rx + 2, ry + 2, 'fill="url(#ks-chrome)"')}
    ${oval(cx, cy, rx - 7, ry - 5, 'fill="#11151a"')}
    ${oval(cx, cy + 1, rx - 10, ry - 7, 'fill="url(#ks-head)"')}
    ${oval(cx, cy + 1, rx * 0.46, ry * 0.46, 'fill="none" stroke="#000" stroke-opacity=".12" stroke-width="2"')}
    <g class="ks-lit">
      ${oval(cx, cy + 1, rx - 9, ry - 6, `fill="${p.hex}" opacity=".88"`)}
      ${oval(cx, cy, rx * 0.4, ry * 0.4, 'fill="#fff" opacity=".65" filter="url(#ks-soft)"')}
      ${oval(cx, cy, rx + 3, ry + 3, `fill="none" stroke="${p.hex}" stroke-width="6"`)}
    </g>`;
}

/** One brass plate: edge, grooves, shine and bell. */
function plate(p, n, cx, cy, rx, ry) {
  const grooves = [0.86, 0.72, 0.6, 0.47].map((k) => oval(cx, cy, rx * k, ry * k, 'fill="none" stroke="#3a2a08" stroke-opacity=".3" stroke-width="1.6"')).join('');
  return `
    ${oval(cx, cy + 5, rx, ry, `fill="${mix(p.hex, '#3a2a08', 0.72)}"`)}
    ${oval(cx, cy, rx, ry, `fill="url(#ks-metal-${n}-${p.id})"`)}
    ${grooves}
    <path d="M${cx} ${cy}L${cx - rx * 0.82} ${cy - ry * 0.5}A${rx} ${ry} 0 0 1 ${cx - rx * 0.4} ${cy - ry * 0.88}Z" fill="#fff" opacity=".2"/>
    <path d="M${cx} ${cy}L${cx + rx * 0.82} ${cy + ry * 0.5}A${rx} ${ry} 0 0 1 ${cx + rx * 0.4} ${cy + ry * 0.88}Z" fill="#fff" opacity=".13"/>
    ${oval(cx, cy, rx, ry, `fill="none" stroke="${mix(p.hex, '#ffffff', 0.35)}" stroke-width="2.5"`)}`;
}
const bell = (p, n, cx, cy, rx) => `
    ${oval(cx, cy - 2, rx * 0.22, rx * 0.085, 'fill="#000" opacity=".25"')}
    <path d="M${cx - rx * 0.2} ${cy - 3}C${cx - rx * 0.17} ${cy - rx * 0.16} ${cx + rx * 0.17} ${cy - rx * 0.16} ${cx + rx * 0.2} ${cy - 3}Q${cx} ${cy + rx * 0.05} ${cx - rx * 0.2} ${cy - 3}Z" fill="url(#ks-metal-${n}-${p.id})" stroke="#3a2a08" stroke-opacity=".4"/>
    <rect x="${cx - 6}" y="${cy - rx * 0.17}" width="12" height="11" rx="4" fill="url(#ks-chrome)"/>`;
const shine = (p, cx, cy, rx, ry) => `
    <g class="ks-lit">
      ${oval(cx, cy, rx, ry, `fill="${p.hex}" opacity=".8"`)}
      ${oval(cx, cy, rx * 0.5, ry * 0.5, 'fill="#fff" opacity=".6" filter="url(#ks-soft)"')}
      ${oval(cx, cy, rx + 3, ry + 3, `fill="none" stroke="${p.hex}" stroke-width="5"`)}
    </g>`;

function cymbal(p, n, { cx, cy, rx, ry, tilt }) {
  return `<g transform="rotate(${tilt} ${cx} ${cy})"><g class="ks-swing" style="transform-origin:${cx}px ${cy}px">
    ${plate(p, n, cx, cy, rx, ry)}${shine(p, cx, cy, rx, ry)}${bell(p, n, cx, cy, rx)}</g></g>`;
}

/** Two plates, one on the other; the top one lifts when the hit is open. */
function hat(p, n, { cx, cy, rx, ry, tilt }) {
  return `<g transform="rotate(${tilt} ${cx} ${cy})"><g class="ks-swing" style="transform-origin:${cx}px ${cy}px">
    ${plate(p, n, cx, cy + 16, rx, ry)}
    <g class="ks-top">${plate(p, n, cx, cy, rx, ry)}${shine(p, cx, cy, rx, ry)}${bell(p, n, cx, cy, rx)}
      ${line(`M${cx} ${cy - 22}V${cy - 48}`, 5)}</g></g></g>`;
}

/** The bass drum from behind: its head faces you, the beater in front. */
function kick(p, n, { cx, cy, r }) {
  const lugs = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    return `<circle cx="${cx + Math.cos(a) * (r - 8)}" cy="${cy + Math.sin(a) * (r - 8)}" r="6" fill="url(#ks-chrome)"/>`;
  }).join('');
  return `
    ${oval(cx, cy + r, r * 1.2, 26, 'fill="#000" opacity=".55" filter="url(#ks-soft)"')}
    <path d="M${cx - r} ${cy}C${cx - r} ${cy - r * 1.62} ${cx + r} ${cy - r * 1.62} ${cx + r} ${cy}Z" fill="url(#ks-shell-${n}-${p.id})"/>
    <circle cx="${cx}" cy="${cy}" r="${r + 4}" fill="url(#ks-shell-${n}-${p.id})"/>
    <circle cx="${cx}" cy="${cy}" r="${r - 16}" fill="url(#ks-head)"/>
    <circle cx="${cx}" cy="${cy}" r="${r - 16}" fill="#0b0d12" opacity=".42"/>
    ${lugs}
    ${line(`M${cx - r * 0.8} ${cy + r * 0.66}L${cx - r - 34} ${FLOOR}M${cx + r * 0.8} ${cy + r * 0.66}L${cx + r + 34} ${FLOOR}`, 9)}
    <g class="ks-lit">
      <circle cx="${cx}" cy="${cy}" r="${r - 16}" fill="${p.hex}" opacity=".82"/>
      <circle cx="${cx}" cy="${cy}" r="${r + 4}" fill="none" stroke="${p.hex}" stroke-width="8"/>
      <circle cx="${cx}" cy="${cy + 20}" r="${r * 0.3}" fill="#fff" opacity=".55" filter="url(#ks-soft)"/>
    </g>
    <path d="M${cx - 30} ${FLOOR}L${cx - 17} ${FLOOR - 40}H${cx + 17}L${cx + 30} ${FLOOR}Z" fill="url(#ks-chrome)" opacity=".85"/>
    ${line(`M${cx} ${FLOOR - 40}V${cy + 34}`, 7)}
    ${oval(cx, cy + 30, 21, 18, 'fill="#dfe3e8"')}`;
}

/** A three-legged stand up to (x, y). */
const stand = (x, y, foot = x) =>
  `${line(`M${x} ${y}L${foot} ${FLOOR - 34}`, 7)}${line(`M${foot} ${FLOOR - 34}L${foot - 40} ${FLOOR}M${foot} ${FLOOR - 34}L${foot + 40} ${FLOOR}M${foot} ${FLOOR - 34}V${FLOOR - 6}`, 5)}`;

// where each one sits; `tag` is its name plate, `top` the middle of what you hit
const PLACE = {
  crash: { cx: 212, cy: 132, rx: 140, ry: 48, tilt: -9, tag: [212, 205], pad: 16 },
  hat: { cx: 132, cy: 306, rx: 106, ry: 36, tilt: -5, tag: [132, 376], pad: 16 },
  snare: { cx: 304, cy: 416, rx: 112, ry: 56, depth: 58, tag: [304, 504] },
  tom1: { cx: 396, cy: 230, rx: 92, ry: 50, depth: 62, tilt: 7, tag: [396, 318] },
  tom2: { cx: 606, cy: 230, rx: 100, ry: 54, depth: 70, tilt: -7, tag: [606, 328] },
  floor: { cx: 742, cy: 414, rx: 128, ry: 64, depth: 102, tag: [742, 528] },
  ride: { cx: 858, cy: 222, rx: 134, ry: 50, tilt: 10, tag: [872, 298], pad: 16 },
  kick: { cx: 512, cy: 424, r: 122, tag: [512, 512] },
};
const ORDER = ['kick', 'crash', 'ride', 'tom1', 'tom2', 'hat', 'floor', 'snare']; // back to front

function tag(p) {
  const [x, y] = PLACE[p.id].tag;
  const key = p.key.length > 1 ? p.key.toUpperCase() : p.key;
  const name = p.name.length * 9.4 + 28;
  const cap = key.length * 10 + 18;
  const plate = (cls, w, keyed) => `
    <g class="${cls}">
      <rect class="ks-tag-bg" x="${x - w / 2}" y="${y - 16}" width="${w}" height="32" rx="16"/>
      <rect x="${x - w / 2 + 10}" y="${y - 4}" width="8" height="8" rx="4" fill="${p.hex}"/>
      <text x="${x - w / 2 + 24}" y="${y + 6}">${p.name}</text>
      ${keyed ? `<rect class="ks-cap" x="${x + w / 2 - cap - 5}" y="${y - 12}" width="${cap}" height="24" rx="6"/><text class="ks-cap-t" x="${x + w / 2 - cap / 2 - 5}" y="${y + 5}">${key}</text>` : ''}
    </g>`;
  return plate('ks-tag ks-tag-pad', name + 8, false) + plate('ks-tag ks-tag-key', name + cap + 14, true);
}

function drawing(n) {
  const piece = (id) => {
    const p = pieceOf(id);
    const at = PLACE[id];
    const hit = at.r ? oval(at.cx, at.cy, at.r + 12, at.r + 12) : oval(at.cx, at.cy, at.rx + 8, at.ry + (at.pad || 8));
    const ring = at.r ? oval(at.cx, at.cy, at.r + 16, at.r + 16) : oval(at.cx, at.cy, at.rx + 15, at.ry + 13);
    const body = id === 'kick' ? kick(p, n, at) : id === 'hat' ? hat(p, n, at) : p.kind === 'cym' ? cymbal(p, n, at) : drum(p, n, at);
    const tilted = p.kind === 'drum' && at.tilt ? `rotate(${at.tilt} ${at.cx} ${at.cy})` : '';
    return `<g class="ks-piece" data-piece="${id}" tabindex="0" role="button" style="--c:${p.hex}">
      <g transform="${tilted}">
        <g class="ks-halo">${oval(at.cx, at.cy, (at.r || at.rx) * 1.45, at.r ? at.r * 1.45 : at.ry * 2, `fill="url(#ks-glow-${n}-${id})"`)}</g>
        <g class="ks-body">${body}</g>
        <g class="ks-ring">${ring}</g>
      </g>
      <g class="ks-hitarea" fill="transparent">${hit}</g>
    </g>`;
  };
  return `<svg class="ks-kit" viewBox="18 56 986 556" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Your drum kit, seen from the stool">
    <defs>
      <linearGradient id="ks-chrome" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1000" y2="620" spreadMethod="reflect">
        <stop offset="0" stop-color="#f4f6f8"/><stop offset=".04" stop-color="#8b949d"/><stop offset=".09" stop-color="#dfe4e9"/><stop offset=".14" stop-color="#5d666f"/><stop offset=".2" stop-color="#c9d0d6"/>
      </linearGradient>
      <radialGradient id="ks-head" cx=".45" cy=".4" r=".7">
        <stop offset="0" stop-color="#f3f1ea"/><stop offset=".7" stop-color="#c9c8c4"/><stop offset="1" stop-color="#8e9096"/>
      </radialGradient>
      <radialGradient id="ks-rug" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="#6c5a7e" stop-opacity=".55"/><stop offset=".7" stop-color="#3a3147" stop-opacity=".35"/><stop offset="1" stop-color="#3a3147" stop-opacity="0"/>
      </radialGradient>
      <filter id="ks-soft" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="9"/></filter>
      ${PIECES.map((p) => paints(p, n)).join('')}
    </defs>
    ${oval(500, 520, 520, 120, 'fill="url(#ks-rug)"')}
    ${stand(212, 140, 190)}${stand(858, 230, 900)}${stand(132, 320, 120)}${stand(304, 470)}
    ${line(`M512 320V250M512 262L420 250M512 262L580 250`, 9)}
    ${line(`M640 440L628 ${FLOOR}M848 440L862 ${FLOOR}M742 500V${FLOOR - 4}`, 7)}
    <path d="M92 ${FLOOR}L112 ${FLOOR - 36}H146L160 ${FLOOR}Z" fill="url(#ks-chrome)" opacity=".8"/>
    ${ORDER.map(piece).join('')}
    <g class="ks-tags">${PIECES.map((p) => `<g data-tag="${p.id}">${tag(p)}</g>`).join('')}</g>
  </svg>`;
}

/* --------------------------------------------------------------- the screen -- */

let drawn = 0;

export function kitSetup(box, { onDone } = {}) {
  const still = () => document.documentElement.dataset.calm === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let walk = null; // { i, got, used } while walking through the kit
  let single = null; // the piece being taught on its own
  let cancel = null;
  let finished = false;
  let note = '';
  let sureTimer = 0;
  let noteTimer = 0;

  const dot = h('span.ks-dot');
  const status = h('p.ks-status', { role: 'status' });
  const picker = h('select.ks-pick', { 'aria-label': 'Which drum kit', onchange: () => (kitInput.setDevice(picker.value), picker.blur()) });
  const less = h('button.btn.ks-step', { type: 'button', 'aria-label': 'Less sensitive', title: 'Less sensitive', text: '−', onclick: () => (kitInput.sensitivity -= 0.25) });
  const more = h('button.btn.ks-step', { type: 'button', 'aria-label': 'More sensitive', title: 'More sensitive', text: '+', onclick: () => (kitInput.sensitivity += 0.25) });
  const pips = h('span.ks-pips', { role: 'img' }, ...Array.from({ length: 7 }, () => h('i')));
  const sense = h('div.ks-sense', null, h('span.ks-label', { text: 'Sensitivity' }), less, pips, more);
  const over = h('button.btn.ghost.ks-over', { type: 'button', text: 'Start over', onclick: () => startOver() });

  const stage = h('div.ks-stage', { html: drawing(++drawn) });
  const svg = stage.querySelector('svg');

  const steps = h('div.ks-steps', { 'aria-hidden': 'true' }, ...WALK.map((id) => h('i', { style: `--c:${pieceOf(id).hex}` })));
  const say = h('strong.ks-say', { 'aria-live': 'polite' });
  const sub = h('span.ks-sub');
  const go = h('button.btn.primary.ks-go', { type: 'button', onclick: () => startWalk() });
  const skip = h('button.btn.ks-skip', { type: 'button', text: 'I don’t have this one', onclick: () => next(false) });
  const stop = h('button.btn.ghost.ks-stop', { type: 'button', text: 'Stop', onclick: () => quit() });
  const done = onDone ? h('button.btn.ks-done', { type: 'button', text: 'Done', onclick: () => onDone() }) : null;
  const bar = h('div.ks-bar', null, h('div.ks-words', null, steps, say, sub), h('div.ks-acts', null, skip, stop, go, done));

  const own = () => drumSound.muted || drumSound.ownOf(kitInput.name) === true;
  const hears = h('button.btn.ks-hears', { type: 'button', title: 'Choose your kit if you hear its own sound, or every hit sounds twice', onclick: () => (drumSound.setOwn(kitInput.name, !own()), hears.blur()) });
  const root = h('div.ks-root', null, h('div.ks-head', null, h('div.ks-conn', null, dot, status), picker, sense, hears, over), stage, bar);
  box.append(root);

  const el = (id) => svg.querySelector(`[data-piece="${id}"]`);

  /* ---- what it says ---- */

  const waiting = () => (walk ? WALK[walk.i] : single);

  function paint() {
    const conn = kitInput.connected;
    root.classList.toggle('ks-has-kit', !!conn);
    hears.hidden = conn?.kind !== 'midi';
    hears.textContent = `Your hits sound from: ${own() ? 'your kit' : 'Stagehand'}`;
    status.textContent = conn ? `${conn.name} is connected` : kitInput.error || 'No kit plugged in. You can play with your computer keys.';
    const at = Math.round((kitInput.sensitivity - 0.5) / 0.25) + 1;
    [...pips.children].forEach((i, k) => i.classList.toggle('on', k < at));
    pips.setAttribute('aria-label', `Sensitivity ${at} of 7`);
    less.disabled = at <= 1;
    more.disabled = at >= 7;

    const id = waiting();
    const p = id && pieceOf(id);
    root.classList.toggle('ks-listening', !!p);
    for (const g of svg.querySelectorAll('.ks-piece')) {
      const gid = g.dataset.piece;
      g.classList.toggle('ks-wait', gid === id);
      g.classList.toggle('ks-got', !!(walk && walk.got.has(gid)));
      const pads = kitInput.padsFor(gid);
      g.setAttribute('aria-label', `${pieceOf(gid).name}. ${conn ? (pads.length ? 'Teach it a different pad' : 'No pad yet. Teach it one') : `Computer key ${pieceOf(gid).key}`}`);
    }
    [...steps.children].forEach((i, k) => {
      i.classList.toggle('on', !!walk && k === walk.i);
      i.classList.toggle('past', !!walk && k < walk.i);
    });
    steps.hidden = !walk;
    skip.hidden = !walk;
    stop.hidden = !p;
    stop.textContent = walk ? 'Stop' : 'Cancel';
    go.hidden = !!p;
    go.textContent = finished ? 'Set up again' : 'Set up my kit';
    go.classList.toggle('primary', !finished);
    if (done) {
      done.hidden = !!p;
      done.classList.toggle('primary', finished);
    }

    if (p) {
      say.textContent = `Hit your ${p.name.toLowerCase()} now`;
      sub.textContent = !conn ? 'Plug your kit in by USB. On a game controller, press any button first.' : walk ? `${walk.i + 1} of ${WALK.length}` : 'The next pad you hit becomes this one.';
    } else if (finished) {
      say.textContent = 'Your kit is ready';
      sub.textContent = 'Play anything to try it.';
    } else {
      say.textContent = note || (conn ? 'Play your kit and watch it light up' : 'Try your keys and watch the kit light up');
      sub.textContent = conn ? 'Wrong drum lit, or none? Click that drum to teach it.' : 'Each drum shows its key. Hold Shift to hit harder.';
    }
  }

  async function paintDevices() {
    const list = await kitInput.devices();
    if (!root.isConnected) return;
    const name = kitInput.connected?.kind === 'midi' ? kitInput.name : '';
    const chosen = list.find((d) => d.id === kitInput.deviceId);
    picker.hidden = !(list.length > 1 || (list.length === 1 && !name));
    picker.replaceChildren(h('option', { value: '', text: 'Pick for me' }), ...list.map((d) => h('option', { value: d.id, text: d.label })));
    picker.value = chosen ? chosen.id : '';
  }

  function flashNote(text) {
    note = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      note = '';
      paint();
    }, 3500);
  }

  /* ---- teaching ---- */

  function drop() {
    if (cancel) cancel();
    cancel = null;
  }

  function listen() {
    drop();
    const id = waiting();
    if (!id) return;
    cancel = kitInput.learn(
      id,
      ({ key }) => {
        cancel = null;
        if (walk) {
          walk.used.add(key);
          walk.got.add(id);
          next(true);
        } else {
          single = null;
          flashNote(`${pieceOf(id).name} is set`);
          paint();
        }
      },
      { skip: walk?.used },
    );
  }

  function startWalk() {
    walk = { i: 0, got: new Set(), used: new Set() };
    single = null;
    finished = false;
    listen();
    paint();
    skip.focus({ preventScroll: true });
  }

  function next() {
    if (!walk) return;
    walk.i += 1;
    if (walk.i >= WALK.length) {
      walk = null;
      finished = true;
      drop();
      paint();
      (done || go).focus({ preventScroll: true });
      return;
    }
    listen();
    paint();
  }

  function quit() {
    walk = null;
    single = null;
    drop();
    paint();
    go.focus({ preventScroll: true });
  }

  function teach(id) {
    finished = false;
    if (walk) walk.i = WALK.indexOf(id);
    else if (!kitInput.connected) {
      flashNote(`No kit plugged in. Press ${pieceOf(id).key} to play the ${pieceOf(id).name.toLowerCase()}.`);
      light({ piece: id, vel: 0.6 });
      return paint();
    } else single = id;
    listen();
    paint();
  }

  function startOver() {
    if (!over.classList.contains('ks-sure')) {
      over.classList.add('ks-sure');
      over.textContent = 'Press again to forget my pads';
      sureTimer = setTimeout(unsure, 3500);
      return;
    }
    unsure();
    quit();
    finished = false;
    kitInput.resetMap();
    flashNote('Back to the usual pads');
    paint();
  }
  function unsure() {
    clearTimeout(sureTimer);
    over.classList.remove('ks-sure');
    over.textContent = 'Start over';
  }

  /* ---- hits ---- */

  function light({ piece, vel, open }) {
    const g = el(piece);
    if (!g) return;
    const strong = 0.35 + 0.65 * vel;
    const calm = still();
    const fade = (node, from, ms) => node && node.animate([{ opacity: from }, { opacity: from * 0.6, offset: 0.3 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
    fade(g.querySelector('.ks-lit'), strong, 420);
    fade(g.querySelector('.ks-halo'), strong, 520);
    if (calm) return;
    const swing = g.querySelector('.ks-swing');
    if (swing) {
      const d = (2 + 7 * vel) * (piece === 'hat' ? 0.3 : 1) * (piece === 'ride' ? -0.6 : 1);
      swing.animate(
        [0, d, -d * 0.65, d * 0.4, -d * 0.22, d * 0.1, 0].map((a) => ({ transform: `rotate(${a}deg)` })),
        { duration: piece === 'hat' ? 380 : 1100, easing: 'ease-out' },
      );
      if (open) g.querySelector('.ks-top').animate([{ transform: 'translateY(-14px)' }, { transform: 'translateY(-10px)', offset: 0.6 }, { transform: 'none' }], { duration: 520 });
    } else {
      g.querySelector('.ks-body').animate([{ transform: `translateY(${2 + 5 * vel}px)` }, { transform: 'none' }], { duration: 140, easing: 'ease-out' });
    }
  }

  const onHit = (e) => light(e.detail);
  const onChange = () => {
    paint();
    paintDevices();
  };
  kitInput.addEventListener('hit', onHit);
  kitInput.addEventListener('change', onChange);
  drumSound.addEventListener('change', paint);

  svg.addEventListener('click', (e) => {
    const g = e.target.closest('.ks-piece');
    if (g) teach(g.dataset.piece);
  });
  svg.addEventListener('keydown', (e) => {
    const g = e.target.closest('.ks-piece');
    if (!g || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    e.stopPropagation();
    teach(g.dataset.piece);
  });
  // Escape stops the teaching first, before it closes anything around us
  const onEscape = (e) => {
    if (e.key !== 'Escape' || !waiting()) return;
    e.preventDefault();
    e.stopPropagation();
    quit();
  };
  window.addEventListener('keydown', onEscape, true);

  kitInput.start('setup', { keys: true });
  paint();
  paintDevices();

  return {
    destroy() {
      window.removeEventListener('keydown', onEscape, true);
      kitInput.removeEventListener('hit', onHit);
      kitInput.removeEventListener('change', onChange);
      drumSound.removeEventListener('change', paint);
      clearTimeout(sureTimer);
      clearTimeout(noteTimer);
      walk = null;
      single = null;
      drop();
      kitInput.stop('setup');
      root.remove();
    },
  };
}
