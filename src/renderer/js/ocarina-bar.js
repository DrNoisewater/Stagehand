/**
 * The music bar along the bottom of the Ocarina page, three ways: written music (the start), round buttons on five
 * lines like the song box in the games, or big letters with a line for how long. It shows a song to come (quiet), the
 * note due (ringed), the ones you've hit and missed, or, when you just play, every note as you play it. The music is
 * drawn on one canvas (what's written where comes from ocarina-notes.js); the two small choices sit at its right.
 */
import { BUTTON_AT } from './ocarina-songs.js';
import { noteName, LOW, HIGH } from './ocarina.js';
import { engrave, spell, ledgers, shape, keyFor, keyAlter, octaveFor, SIG_STEPS } from './ocarina-notes.js';

export const VIEWS = [['sheet', 'Sheet music'], ['buttons', 'Buttons'], ['letters', 'Letters']];
export const SIZES = [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']];
const ICONS = {
  sheet: '<path d="M2 5h16M2 9h16M2 13h16" stroke-width="1"/><ellipse cx="8" cy="14" rx="3" ry="2.2" fill="currentColor" stroke="none"/><path d="M10.8 14V3"/>',
  buttons: '<circle cx="6" cy="12" r="4.2" fill="currentColor" stroke="none"/><circle cx="14" cy="7" r="4.2"/>',
  letters: '<path d="M5 12l5-10 5 10M7 8.5h6"/><path d="M3 16h14" stroke-width="2.6"/>',
};
const FREE_MAX = 12;
// just playing: written the one way for everything the ocarina can play
const FREE_OCTAVE = octaveFor(Array.from({ length: HIGH - LOW + 1 }, (_, i) => ({ n: LOW + i })));
const INK = '#eef2ff';
const QUIET = '#aeb8d8';
const LINE = 'rgba(214, 226, 255, 0.3)';
const COLOURS = { button: ['#fff3a8', '#f5c531', '#a87a06'], a: ['#b8fff0', '#2fc7b4', '#0d6f73'], note: ['#ffffff', '#d7def0', '#8f9ab8'] };
const MISS = '#ff8f9c';
const FONT = 'Archivo, system-ui, sans-serif';
// which line or space a button sits on, counted up from low A (sharps and flats sit with their letter)
const DIA = [0, 0, 1, 2, 2, 3, 3, 4, 4, 5, 6, 6]; // for C … B
const stepFor = (n) => DIA[((n % 12) + 12) % 12] + 7 * (Math.floor(n / 12) - 1) - 33;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.decoration === 'reduced';
const setOf = (n) => (!BUTTON_AT[n] ? COLOURS.note : BUTTON_AT[n].id === 'a' ? COLOURS.a : COLOURS.button);

export function createMusicBar(host, { onNote = null, view = 'sheet', size = 'medium', onPick = null } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'oc-barcanvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'The music bar');
  const tools = document.createElement('div');
  tools.className = 'oc-tools';
  host.append(canvas, tools);
  const g = canvas.getContext('2d');

  let notes = []; // { n, t, d, state, at (when it was hit), marked; just playing: seq, len, open }
  let timed = false;
  let free = true;
  let sections = null; // the time signatures, when the tune has them
  let current = -1;
  let head = null; // in the units of t
  let wrong = null; // { n, at }
  let labels = 'both';
  let gel = '#5cc8ff';
  let flash = null; // { gel, name, at }
  let scroll = 0;
  let freeSeq = 0;
  let raf = 0;
  let live = null; // the note sounding right now, shown at once
  let spots = []; // where each note was drawn, for clicking
  let lit = -1; // the one just clicked
  let litAt = 0;
  let last = 0;
  let score = null; // the written music, worked out once per song
  let laid = null; // where everything goes, worked out again when the size or the view changes
  let octave = 0; // sheet music: what's added to a note to write it (one choice for the whole song)
  const written = (n, fifths) => spell(n + octave, fifths);
  const clock = () => performance.now() / 1000;

  // ------------------------------------------------------------ the choices
  const button = (cls, title, html, onclick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = html;
    b.addEventListener('click', () => {
      b.blur();
      onclick();
    });
    return b;
  };
  const pickView = (v) => (setView(v), onPick && onPick({ view, size }));
  const pickSize = (v) => (setSize(v), onPick && onPick({ view, size }));
  const viewButtons = VIEWS.map(([id, name]) => button('oc-view', name, `<svg viewBox="0 0 20 19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[id]}</svg><span>${name}</span>`, () => pickView(id)));
  const sizeButtons = SIZES.map(([id, name]) => button(`oc-size ${id}`, `${name} music bar`, 'A', () => pickSize(id)));
  const sizes = document.createElement('div');
  sizes.className = 'oc-sizes';
  sizes.append(...sizeButtons);
  tools.append(...viewButtons, sizes);

  function setView(v) {
    view = VIEWS.some((x) => x[0] === v) ? v : 'sheet';
    VIEWS.forEach(([id], i) => viewButtons[i].setAttribute('aria-pressed', String(id === view)));
    laid = null;
  }
  function setSize(v) {
    size = SIZES.some((x) => x[0] === v) ? v : 'medium';
    SIZES.forEach(([id], i) => sizeButtons[i].setAttribute('aria-pressed', String(id === size)));
    host.dataset.size = size;
    laid = null;
  }
  setView(view);
  setSize(size);

  const fit = () => {
    const k = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const ht = canvas.clientHeight;
    if (w && (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(ht * k))) {
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(ht * k);
    }
    g.setTransform(k, 0, 0, k, 0, 0);
    return [w, ht];
  };

  function frame(ms) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (ms - (last || ms)) / 1000);
    last = ms;
    draw(ms / 1000, dt);
  }

  // ------------------------------------------------------------ small drawing
  const line = (x1, y1, x2, y2, width, colour) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  };
  const disc = (x, y, r, colour) => {
    g.fillStyle = colour;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const text = (t, x, y, px, colour, weight = 700) => {
    g.fillStyle = colour;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${weight} ${Math.round(px)}px ${FONT}`;
    g.fillText(t, x, y);
  };
  const ball = (x, y, n, rr, alpha) => {
    const set = setOf(n);
    g.globalAlpha = alpha;
    const fill = g.createRadialGradient(x - rr * 0.35, y - rr * 0.45, rr * 0.1, x, y, rr);
    fill.addColorStop(0, set[0]);
    fill.addColorStop(0.55, set[1]);
    fill.addColorStop(1, set[2]);
    disc(x, y, rr, fill);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.ellipse(x - rr * 0.18, y - rr * 0.52, rr * 0.5, rr * 0.24, -0.25, 0, 7);
    g.fill();
    g.globalAlpha = 1;
  };
  /** The ring round the note due now. */
  const ring = (x, y, r, now) => {
    const calm = still();
    g.lineWidth = 2.2;
    g.strokeStyle = gel;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.stroke();
    if (calm) return;
    const p = (now * 1.2) % 1;
    g.globalAlpha = 1 - p;
    g.beginPath();
    g.arc(x, y, r + p * 8, 0, 7);
    g.stroke();
    g.globalAlpha = 1;
  };

  // ------------------------------------------------------------ written music
  /** The treble clef, in staff spaces round the G line. */
  function clef(x, gy, sp) {
    g.save();
    g.translate(x, gy);
    g.scale(sp, sp);
    g.strokeStyle = INK;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const part = (width, d) => {
      g.lineWidth = width;
      g.stroke(new Path2D(d));
    };
    part(0.2, 'M-.55 2.25C-.7 2.95 .75 3.05 .55 1.9');
    part(0.14, 'M.55 1.9L-.1 -2.8C-.3 -3.8 .2 -4.6 .65 -4.55');
    part(0.2, 'M.65 -4.55C1.1 -4.2 1.05 -3.15 .3 -2.35');
    part(0.3, 'M.3 -2.35C-.5 -1.55 -1.35 -.9 -1.3 .15C-1.25 1.1 -.45 1.6 .35 1.6');
    part(0.24, 'M.35 1.6C1.15 1.55 1.6 1 1.55 .35C1.5 -.35 1 -.75 .4 -.75');
    part(0.17, 'M.4 -.75C-.2 -.75 -.65 -.3 -.55 .25C-.48 .65 -.15 .9 .2 .9');
    disc(-0.3, 2.2, 0.32, INK);
    g.restore();
  }
  function accidental(x, y, alter, sp, colour) {
    g.lineCap = 'butt';
    if (alter > 0) {
      for (const dx of [-0.22, 0.22]) line(x + dx * sp, y - 1.25 * sp, x + dx * sp, y + 1.25 * sp, Math.max(1, sp * 0.11), colour);
      for (const dy of [-0.42, 0.42]) line(x - 0.48 * sp, y + (dy + 0.14) * sp, x + 0.48 * sp, y + (dy - 0.14) * sp, sp * 0.26, colour);
    } else if (alter < 0) {
      line(x - 0.3 * sp, y - 1.7 * sp, x - 0.3 * sp, y + 0.5 * sp, Math.max(1, sp * 0.12), colour);
      g.lineWidth = sp * 0.18;
      g.beginPath();
      g.moveTo(x - 0.3 * sp, y - 0.25 * sp);
      g.bezierCurveTo(x + 0.6 * sp, y - 0.8 * sp, x + 0.65 * sp, y - 0.05 * sp, x - 0.3 * sp, y + 0.5 * sp);
      g.stroke();
    } else {
      line(x - 0.25 * sp, y - 1.3 * sp, x - 0.25 * sp, y + 0.6 * sp, Math.max(1, sp * 0.11), colour);
      line(x + 0.25 * sp, y - 0.6 * sp, x + 0.25 * sp, y + 1.3 * sp, Math.max(1, sp * 0.11), colour);
      for (const dy of [-0.42, 0.42]) line(x - 0.28 * sp, y + (dy + 0.1) * sp, x + 0.28 * sp, y + (dy - 0.1) * sp, sp * 0.24, colour);
    }
  }
  /** A rest of this length, its staff's middle line at y. */
  function rest(x, mid, v, sp, colour) {
    const { base, dots, flags } = shape(v);
    g.fillStyle = colour;
    g.strokeStyle = colour;
    if (base >= 16) g.fillRect(x - 0.65 * sp, mid - sp, 1.3 * sp, 0.52 * sp);
    else if (base === 8) g.fillRect(x - 0.65 * sp, mid - 0.52 * sp, 1.3 * sp, 0.52 * sp);
    else if (base === 4) {
      g.save();
      g.translate(x, mid);
      g.scale(sp, sp);
      g.fill(new Path2D('M-.3 -1.5L.4 -.6C.05 -.2 .05 .15 .45 .65C-.05 .5 -.3 .7 -.2 1C-.15 1.2 0 1.35 .15 1.5C-.35 1.25 -.65 .9 -.5 .6C-.38 .35 -.05 .35 .15 .42L-.45 -.35C-.1 -.75 -.05 -1.05 -.3 -1.5Z'));
      g.restore();
    } else {
      for (let i = 0; i < flags; i++) {
        const cy = mid + (i - 0.5) * sp;
        const dx = -i * 0.25 * sp;
        disc(x - 0.3 * sp + dx, cy, 0.24 * sp, colour);
        g.lineWidth = sp * 0.13;
        g.beginPath();
        g.moveTo(x - 0.3 * sp + dx, cy);
        g.quadraticCurveTo(x + dx, cy + 0.45 * sp, x + 0.45 * sp + dx, cy - 0.2 * sp);
        g.stroke();
      }
      line(x + 0.45 * sp, mid - 0.7 * sp, x - 0.15 * sp - (flags - 1) * 0.25 * sp, mid + (flags + 0.1) * sp, sp * 0.14, colour);
    }
    if (dots) disc(x + 1.1 * sp, mid - 0.5 * sp, 0.18 * sp, colour);
  }
  function head1(x, y, base, sp, colour) {
    g.fillStyle = colour;
    g.strokeStyle = colour;
    g.save();
    g.translate(x, y);
    g.beginPath();
    if (base >= 16) {
      g.ellipse(0, 0, 0.76 * sp, 0.5 * sp, 0, 0, 7);
      g.ellipse(0, 0, 0.3 * sp, 0.42 * sp, -0.75, 0, 7);
      g.fill('evenodd');
    } else {
      g.ellipse(0, 0, 0.66 * sp, 0.47 * sp, -0.36, 0, 7);
      if (base === 8) {
        g.ellipse(0, 0, 0.55 * sp, 0.24 * sp, -0.55, 0, 7);
        g.fill('evenodd');
      } else g.fill();
    }
    g.restore();
  }

  /** What's written, and how far along everything sits. Worked out again only when something changes. */
  function layout(sp) {
    if (laid && laid.sp === sp && laid.view === view) return laid;
    if (!score) {
      const tune = engrave(notes, sections);
      const fifths = keyFor(notes);
      // sharps and flats: only when the line or space isn't already that way (in this bar)
      const key = keyAlter(fifths);
      const held = new Map();
      let inBar = -1;
      for (const x of tune.items) {
        if (x.rest) continue;
        const s = written(x.n, fifths);
        x.step = s.step;
        if (x.bar !== inBar || !tune.bars.length) held.clear();
        inBar = x.bar;
        const was = held.has(s.step) ? held.get(s.step) : key[s.letter];
        x.acc = !x.tied && was !== s.alter ? s.alter : null;
        held.set(s.step, s.alter);
      }
      score = { ...tune, fifths };
    }
    const items = score.items;
    const at = []; // x of each item
    const barX = [];
    const sigX = [];
    const anchors = []; // [sixteenths, x], for the moving line
    const xs = notes.map(() => undefined);
    const ppb = sp * 4.6;
    let x = sp * 1.3;
    let b = 0;
    let k = 1;
    for (const item of items) {
      while (b < score.bars.length && score.bars[b] <= item.s) {
        barX.push(x - sp * 0.5);
        x += sp * 0.9;
        b++;
      }
      if (k < score.sigs.length && score.sigs[k].s <= item.s) {
        sigX.push([x, score.sigs[k]]);
        x += sp * 2.6;
        k++;
      }
      if (item.acc !== null && item.acc !== undefined) x += sp * 1.3;
      const adv = Math.max(sp * (shape(item.len).dots ? 3 : 2.4), (item.len / 4) * ppb);
      const here = item.whole ? x + adv / 2 - sp : x;
      at.push(here);
      anchors.push([item.s, here]);
      if (!item.rest && xs[item.i] === undefined) xs[item.i] = here;
      x += adv;
    }
    const lastItem = items[items.length - 1];
    if (lastItem) anchors.push([lastItem.s + lastItem.len, x]);
    laid = { sp, view, at, barX, sigX, anchors, xs, total: x + sp };
    return laid;
  }
  const along = (anchors, s) => {
    if (!anchors.length) return 0;
    let i = 0;
    while (i + 1 < anchors.length && anchors[i + 1][0] <= s) i++;
    const a = anchors[i];
    const b = anchors[i + 1];
    if (!b) return a[1];
    if (s < a[0]) return a[1] - (a[0] - s) * ((b[1] - a[1]) / Math.max(1, b[0] - a[0]));
    return a[1] + ((s - a[0]) / Math.max(1, b[0] - a[0])) * (b[1] - a[1]);
  };

  // ------------------------------------------------------------ drawing it
  function draw(now, dt) {
    const [W, H] = fit();
    if (!W || !H) return;
    g.clearRect(0, 0, W, H);
    const calm = still();
    const fl = flash ? Math.max(0, 1 - (now - flash.at) / 7) : 0;
    if (fl > 0) {
      g.globalAlpha = fl * (calm ? 0.2 : 0.2 + 0.1 * Math.sin(now * 8));
      g.fillStyle = flash.gel;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
    const edge = fl > 0 ? flash.gel : '';
    if (host.style.borderColor !== edge) host.style.borderColor = edge;

    const sheet = view === 'sheet';
    const letters = view === 'letters';
    const big = size === 'large' ? 1.3 : size === 'small' ? 0.85 : 1;
    // the names (and buttons) have rows of their own along the bottom, clear of the music
    const mark = labels === 'buttons' || labels === 'both';
    const name = labels === 'names' || labels === 'both';
    const rowH = 14 * Math.min(1.2, big);
    const under = letters ? 0 : sheet ? (mark + name) * rowH : name ? rowH : 0;

    // ---- the lines and where a pitch sits
    let half;
    let yStep;
    if (sheet) {
      // room from the lowest note to the highest, however this song is written
      const top = octave ? 14.5 : 17; // steps above the bottom line
      const span = octave ? 20 : 19;
      half = Math.max(3.5, Math.min(9.5, (H - under - 8) / span));
      const base = 4 + (H - under - 8 - span * half) / 2 + top * half;
      yStep = (s) => base - s * half;
    } else {
      // thirteen steps, low A to high F, and a button's height to spare at each end
      half = Math.max(4, Math.min(12, (H - under - 10) / 15.6));
      const base = H - under - 4 - half * 1.8 - (H - under - 10 - 15.6 * half) / 2;
      yStep = (s) => base - s * half;
    }
    const sp = half * 2;
    const r = Math.max(9, Math.min(17, half * 1.55));
    const yOf = sheet ? (s) => yStep(s) : (n) => yStep(stepFor(n));
    const lettersPx = Math.max(20, Math.min(48, H * 0.27));
    const nameY = H * 0.46;
    const barY = nameY + lettersPx * 0.78;

    // ---- what stays put at the left: the clef, the key, the time
    let left = 14;
    const sheetSong = sheet && !free ? layout(sp) : null;
    if (sheet) {
      for (const s of [0, 2, 4, 6, 8]) line(10, yStep(s), W - 10, yStep(s), 1, LINE);
      clef(14 + 1.4 * sp, yStep(2), sp);
      // the small 8: it sounds an octave higher than written
      if (octave) text('8', 14 + 1.9 * sp, yStep(2) - 5.2 * sp, sp * 1.2, INK, 800);
      left = 14 + 3.4 * sp;
      if (sheetSong) {
        const f = score.fifths;
        for (let i = 0; i < Math.abs(f); i++) {
          accidental(left + 0.6 * sp, yStep(SIG_STEPS[f > 0 ? 'sharp' : 'flat'][i]), Math.sign(f), sp, INK);
          left += sp * 1.1;
        }
        let sig = score.sigs[0];
        for (const [x, s] of sheetSong.sigX) if (x <= scroll) sig = s;
        if (sig) {
          timeSig(left + 0.9 * sp, sig, sp, yStep);
          left += sp * 2.2;
        }
      }
    } else if (!letters) {
      for (const s of [2, 4, 6, 8, 10]) line(10, yStep(s), W - 10, yStep(s), 1, LINE);
      clef(14 + 1.4 * half * 1.5, yStep(6), half * 1.5);
      left = 14 + half * 7;
    }
    left += 6;
    const right = W - 10;
    const avail = Math.max(60, right - left);

    // ---- where each note sits along the line
    let xs;
    let total;
    let nowX = 0;
    let ppb = 0;
    const freeStep = Math.min(letters ? 66 * big : 58, avail / FREE_MAX);
    if (free) {
      xs = notes.map((x) => x.seq * freeStep + r + 4);
      total = freeSeq * freeStep + 8;
    } else if (sheet) {
      xs = sheetSong.xs;
      total = sheetSong.total;
      if (timed && head !== null) nowX = along(sheetSong.anchors, head * 4);
      else if (current >= 0) nowX = xs[current] || 0;
    } else {
      // buttons and letters: by time, never closer than a note is wide
      const min = letters ? lettersPx * 1.35 : r * 2 + 10;
      ppb = letters ? lettersPx * 2 : r * 4;
      const points = [];
      let x = min / 2;
      xs = notes.map((note, i) => {
        const next = notes[i + 1];
        const here = x;
        points.push([note.t, here]);
        x += Math.max(min, (next ? next.t - note.t : note.d) * ppb);
        return here;
      });
      if (notes.length) points.push([notes[notes.length - 1].t + notes[notes.length - 1].d, x]);
      total = x;
      if (timed && head !== null) nowX = along(points, head);
      else if (current >= 0 && notes[current]) nowX = xs[current];
    }
    let target = 0;
    if (free) target = Math.max(0, total + (live === null ? 0 : r * 2 + 8) - avail);
    else if (total > avail) target = Math.max(0, Math.min(total - avail * 0.7, nowX - avail / 3));
    scroll += (target - scroll) * (timed && head !== null ? 1 : Math.min(1, dt * 7 || 1));
    const ox = left - scroll;

    g.save();
    g.beginPath();
    g.rect(left - 6, 0, avail + 12, H);
    g.clip();

    // ---- the sweeping line
    if (!free && timed && head !== null) {
      const x = ox + nowX;
      const lg = g.createLinearGradient(x - 26, 0, x, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(1, gel);
      g.globalAlpha = 0.24;
      g.fillStyle = lg;
      g.fillRect(x - 26, 6, 26, H - 12);
      g.globalAlpha = 1;
      g.shadowColor = gel;
      g.shadowBlur = 10;
      g.fillStyle = '#fff';
      g.fillRect(x - 1, 6, 2, H - 12);
      g.shadowBlur = 0;
    }

    /** The names and buttons under a note. */
    const underNote = (x, n, colour) => {
      let y = H - under - 2 + rowH / 2;
      const b = BUTTON_AT[n];
      if (sheet && mark) {
        if (b) text(b.mark, x, y, rowH * 0.9, setOf(n)[1], 850);
        y += rowH;
      }
      if (name) text(noteName(n), x, y, rowH * 0.85, colour, 750);
    };
    const inside = (x) => x > left - 60 && x < right + 60;
    const colourOf = (note, i) => (note.state === 'hit' ? (BUTTON_AT[note.n] ? setOf(note.n)[1] : '#7be8a0') : note.state === 'miss' ? MISS : i === current && !free ? '#fff' : QUIET);

    spots = [];
    if (sheet) drawSheet();
    else drawRow();

    function drawSheet() {
      const headColour = (i) => colourOf(notes[i], i);
      const stemW = Math.max(1.1, sp * 0.11);
      if (free) {
        // just playing: note heads only, since how long isn't known yet
        notes.forEach((note, i) => {
          const x = ox + xs[i] + sp;
          if (!inside(x)) return;
          const s = written(note.n);
          const y = yStep(s.step);
          g.globalAlpha = fadeOf(i);
          for (const l of ledgers(s.step)) line(x - sp, yStep(l), x + sp, yStep(l), 1, LINE);
          if (s.alter) accidental(x - 1.3 * sp, y, s.alter, sp * 0.85, headColour(i));
          head1(x, y, 4, sp, headColour(i));
          underNote(x, note.n, headColour(i));
          g.globalAlpha = 1;
          spots.push({ x, y, n: note.n, i });
          lightUp(x, y, note.n, i);
        });
        return;
      }
      const { at, barX, sigX } = sheetSong;
      const items = score.items;
      for (const x of barX) line(ox + x, yStep(0), ox + x, yStep(8), 1.2, LINE);
      if (notes.length) line(ox + total - sp * 0.6, yStep(0), ox + total - sp * 0.6, yStep(8), 1.2, LINE);
      for (const [x, s] of sigX) timeSig(ox + x + sp * 0.8, s, sp, yStep);
      // which way the stems go, and where beamed ones end
      const stems = items.map((x) => (x.rest ? null : { up: x.step < 4, end: 0 }));
      const yEnd = (k, up) => {
        const y = yStep(items[k].step);
        const free1 = y + (up ? -3.5 : 3.5) * sp;
        return up ? Math.min(free1, yStep(4)) : Math.max(free1, yStep(4)); // far-off notes reach the middle line
      };
      items.forEach((x, k) => {
        if (stems[k]) stems[k].end = yEnd(k, stems[k].up);
      });
      const beamLines = score.beams.map((group) => {
        const steps = group.map((k) => items[k].step);
        const up = Math.max(...steps) - 4 < 4 - Math.min(...steps);
        const sx = (k) => ox + at[k] + (up ? 0.6 : -0.6) * sp;
        const a = group[0];
        const z = group[group.length - 1];
        const slope = Math.max(-sp, Math.min(sp, (yStep(items[z].step) - yStep(items[a].step)) * 0.5)) / Math.max(1, sx(z) - sx(a));
        let base = up ? Infinity : -Infinity;
        for (const k of group) base = (up ? Math.min : Math.max)(base, yEnd(k, up) - slope * (sx(k) - sx(a)));
        for (const k of group) Object.assign(stems[k], { up, end: base + slope * (sx(k) - sx(a)) });
        return { group, up, sx, y: (x) => base + slope * (x - sx(a)) };
      });

      items.forEach((item, k) => {
        const x = ox + at[k];
        if (!inside(x)) return;
        if (item.rest) return rest(x, yStep(4), item.len, sp, QUIET);
        const i = item.i;
        const y = yStep(item.step);
        const colour = headColour(i);
        const { base, dots, flags } = shape(item.len);
        const note = notes[i];
        const since = note.at ? now - note.at : 9;
        const pop = !calm && since < 0.35 ? 1 + Math.sin((since / 0.35) * Math.PI) * 0.4 : 1;
        for (const l of ledgers(item.step)) line(x - sp * 1.05, yStep(l), x + sp * 1.05, yStep(l), 1.2, LINE);
        if (i === current && !item.tied) disc(x, y, sp * 1.15, 'rgba(255,255,255,0.14)');
        if (item.acc !== null) accidental(x - 1.4 * sp, y, item.acc, sp, colour);
        head1(x, y, base, sp * pop, colour);
        if (dots) disc(x + (i === current && !item.tied ? 1.55 : 1.15) * sp, item.step % 2 ? y : y - half, 0.18 * sp, colour);
        const st = stems[k];
        if (base < 16) {
          const sx = x + (st.up ? 0.6 : -0.6) * sp;
          line(sx, y + (st.up ? -0.12 : 0.12) * sp, sx, st.end, stemW, colour);
          if (flags && item.beam < 0) {
            const d = st.up ? 1 : -1;
            for (let f = 0; f < flags; f++) {
              const fy = st.end + d * f * 0.85 * sp;
              g.fillStyle = colour;
              g.beginPath();
              g.moveTo(sx, fy);
              g.bezierCurveTo(sx + 0.15 * sp, fy + d * 0.9 * sp, sx + 1.3 * sp, fy + d * 1.1 * sp, sx + 0.8 * sp, fy + d * 2.5 * sp);
              g.bezierCurveTo(sx + 1 * sp, fy + d * 1.5 * sp, sx + 0.5 * sp, fy + d * 1.1 * sp, sx, fy + d * 0.8 * sp);
              g.fill();
            }
          }
        }
        // a tie curves to the next head, away from the stems
        if (item.tie && items[k + 1]) {
          const x2 = ox + at[k + 1];
          const d = st.up ? 1 : -1;
          const ty = y + d * 0.65 * sp;
          g.fillStyle = colour;
          g.beginPath();
          g.moveTo(x + 0.55 * sp, ty);
          g.quadraticCurveTo((x + x2) / 2, ty + d * 1.1 * sp, x2 - 0.55 * sp, ty);
          g.quadraticCurveTo((x + x2) / 2, ty + d * 0.75 * sp, x + 0.55 * sp, ty);
          g.fill();
        }
        if (!item.tied) {
          underNote(x, item.n, colour);
          spots.push({ x, y, n: item.n, i });
          if (i === current) ring(x, y, sp * 1.15, now);
          if (note.marked) disc(x, 7, 3.5, '#ffb547');
          lightUp(x, y, item.n, i);
        }
      });
      for (const b of beamLines) {
        const d = b.up ? 1 : -1; // towards the heads
        for (let n = 0; n < b.group.length; n++) {
          const k = b.group[n];
          const flags = shape(items[k].len).flags;
          const colour = headColour(items[k].i);
          const thick = sp * 0.5;
          const piece = (x1, x2, level) => {
            const off = d * level * sp * 0.75;
            g.fillStyle = colour;
            g.beginPath();
            g.moveTo(x1 - stemW / 2, b.y(x1) + off);
            g.lineTo(x2 + stemW / 2, b.y(x2) + off);
            g.lineTo(x2 + stemW / 2, b.y(x2) + off + d * thick);
            g.lineTo(x1 - stemW / 2, b.y(x1) + off + d * thick);
            g.fill();
          };
          const next = b.group[n + 1];
          const prev = b.group[n - 1];
          if (next !== undefined) piece(b.sx(k), b.sx(next), 0);
          if (flags > 1) {
            const two = (j) => j !== undefined && shape(items[j].len).flags > 1;
            if (two(next)) piece(b.sx(k), b.sx(next), 1);
            else if (!two(prev)) piece(prev === undefined ? b.sx(k) : b.sx(k) - sp, prev === undefined ? b.sx(k) + sp : b.sx(k), 1);
          }
        }
      }
    }

    function drawRow() {
      for (let i = 0; i < notes.length; i++) {
        const x = ox + xs[i];
        if (!inside(x)) continue;
        const note = notes[i];
        const y = letters ? nameY : yOf(note.n);
        const fade = free ? fadeOf(i) : 1;
        const since = note.at ? now - note.at : 9;
        const pop = !calm && since < 0.35 ? 1 + Math.sin((since / 0.35) * Math.PI) * 0.35 : 1;
        const colour = colourOf(note, i);
        spots.push({ x, y, n: note.n, i });
        g.globalAlpha = fade;
        if (letters) {
          const b = BUTTON_AT[note.n];
          text(noteName(note.n), x, y, lettersPx * pop, colour, 850);
          // high and low: a dot over or under
          if (note.n >= 84) disc(x, y - lettersPx * 0.56, 3, colour);
          if (note.n < 72) disc(x, y + lettersPx * 0.5, 3, colour);
          if (mark && b) text(b.mark, x, y - lettersPx * 0.86, lettersPx * 0.4, setOf(note.n)[1], 850);
          const long = free ? Math.min(freeStep - 8, 6 + (note.len || 0) * 36) : Math.max(8, note.d * ppb - 8);
          const from = x - Math.min(lettersPx * 0.4, long / 2);
          g.fillStyle = note.state ? colour : BUTTON_AT[note.n] ? setOf(note.n)[1] : COLOURS.note[2];
          g.globalAlpha = note.state || i === current ? fade : 0.4;
          g.beginPath();
          g.roundRect(from, barY, long, Math.max(5, lettersPx * 0.18), 4);
          g.fill();
          g.globalAlpha = 1;
          if (i === current && !free) ring(x, y, lettersPx * 0.72, now);
        } else {
          const next = xs[i + 1] !== undefined ? ox + xs[i + 1] - r - 4 : Infinity;
          // how long it lasts, in time
          const end = timed && !free ? Math.min(next, x + note.d * ppb - 8) : 0;
          if (end > x + r) {
            g.globalAlpha = note.state === 'hit' ? 0.75 : 0.25;
            g.fillStyle = note.state === 'miss' ? '#a4474f' : setOf(note.n)[1];
            g.beginPath();
            g.roundRect(x, y - 3, end - x, 6, 3);
            g.fill();
            g.globalAlpha = 1;
          }
          const inBall = BUTTON_AT[note.n] && mark ? BUTTON_AT[note.n].mark : noteName(note.n);
          const px = r * (inBall.length > 1 ? 0.9 : 1.05) * pop;
          if (note.state === 'hit') {
            ball(x, y, note.n, r * pop, fade);
            g.globalAlpha = fade;
            text(inBall, x, y + 1, px, '#10142a', 800);
          } else if (note.state === 'miss') {
            disc(x, y, r, '#5a2630');
            text(inBall, x, y + 1, px, '#f0b6bd', 800);
          } else {
            // still to come: its outline, with a breath of its colour (dark behind, so the lines don't cross it)
            disc(x, y, r, '#0e1226');
            ball(x, y, note.n, r, i === current ? 0.55 : 0.16);
            g.lineWidth = 2;
            g.strokeStyle = setOf(note.n)[BUTTON_AT[note.n] ? 1 : 2];
            g.beginPath();
            g.arc(x, y, r - 1, 0, 7);
            g.stroke();
            text(inBall, x, y + 1, px, '#fff', 800);
          }
          if (name) underNote(x, note.n, colour);
          if (i === current && !free) ring(x, y, r + 4, now);
        }
        g.globalAlpha = 1;
        if (note.marked) disc(x, 7, 3.5, '#ffb547');
        lightUp(x, y, note.n, i);
      }
    }

    // sounding right now and it's this one, or just clicked: lit
    function lightUp(x, y, n, i) {
      if (!((!free && i === current && live === n) || (i === lit && now - litAt < 0.6))) return;
      const rr = letters ? lettersPx * 0.6 : sheet ? sp * 0.95 : r * 1.18;
      ball(x, y, n, rr, 1);
      text(noteName(n), x, y + 1, rr * 0.95, '#10142a', 850);
    }
    /** A note that isn't written: what you're playing, at its real pitch. */
    function loose(x, n, alpha, bright) {
      g.globalAlpha = alpha;
      const rr = letters ? lettersPx * 0.55 : sheet ? Math.max(8, sp * 0.8) : r * 0.85;
      let y = letters ? nameY : sheet ? yStep(written(n).step) : yOf(n);
      if (sheet) for (const l of ledgers(written(n).step)) line(x - rr - 4, yStep(l), x + rr + 4, yStep(l), 1.2, LINE);
      if (bright) ball(x, y, n, rr, alpha);
      else disc(x, y, rr, '#6b7188');
      g.globalAlpha = alpha;
      text(noteName(n), x, y + 1, rr * 0.95, bright ? '#10142a' : '#fff', 850);
      g.globalAlpha = 1;
    }
    const beside = () => (current >= 0 && xs[current] !== undefined ? ox + xs[current] + (letters ? lettersPx : r * 1.9) : left + avail / 2);
    // the note you're making, the instant you make it
    if (live !== null && (free || notes[current]?.n !== live)) loose(free ? ox + freeSeq * freeStep + r + 4 + (sheet ? sp : 0) : beside(), live, 1, free);
    // a note that wasn't the one: grey, for a moment
    if (wrong && live === null && now - wrong.at < 0.9) loose(beside(), wrong.n, 1 - Math.max(0, now - wrong.at - 0.4) * 2, false);
    g.restore();

    if (free && !notes.length && !flash) {
      const say = 'Play something. The old songs wake it up.';
      g.font = `600 15px ${FONT}`;
      const w = g.measureText(say).width + 24;
      const y = sheet ? yStep(4) : H / 2;
      g.fillStyle = 'rgba(9, 12, 26, 0.94)';
      g.fillRect(left + avail / 2 - w / 2, y - 14, w, 28);
      text(say, left + avail / 2, y, 15, 'rgba(238,242,255,0.72)', 600);
    }
    if (flash) banner(now, calm, W, H, left + avail / 2);
  }
  const fadeOf = (i) => {
    const age = notes.length - 1 - i;
    return notes.length > FREE_MAX && i < notes.length - FREE_MAX ? 0.1 : Math.max(0.3, 1 - Math.max(0, age - 6) * 0.14);
  };
  function timeSig(x, sig, sp, yStep) {
    g.fillStyle = INK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${Math.round(sp * 2.6)}px Georgia, 'Times New Roman', serif`;
    // lining figures fill two spaces each
    for (const [t, s] of [[sig.num, 6], [sig.den, 2]]) g.fillText(String(t), x, yStep(s) + sp * 0.04);
  }
  function banner(now, calm, W, H, x) {
    const age = now - flash.at;
    if (age > 8) {
      flash = null;
      return;
    }
    const a = Math.min(1, 0.4 + age * 10) * Math.min(1, (8 - age) / 1.2);
    const s = calm ? 1 : 1 + Math.max(0, 0.35 - age) * 1.2;
    const tall = Math.min(70, H * 0.44);
    g.save();
    g.globalAlpha = a;
    g.translate(x, H / 2);
    g.scale(s, s);
    g.font = `850 ${Math.round(tall * 0.6)}px ${FONT}`;
    const tw = g.measureText(flash.name).width;
    g.fillStyle = 'rgba(8,10,22,0.86)';
    g.beginPath();
    g.roundRect(-tw / 2 - 22, -tall / 2, tw + 44, tall, tall / 2);
    g.fill();
    g.strokeStyle = flash.gel;
    g.lineWidth = 2;
    g.stroke();
    g.shadowColor = flash.gel;
    g.shadowBlur = 18;
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(flash.name, 0, 2);
    g.restore();
  }

  const under = (e) => {
    const b = canvas.getBoundingClientRect();
    const x = e.clientX - b.left;
    const y = e.clientY - b.top;
    let best = null;
    for (const q of spots) {
      const d = Math.hypot(q.x - x, q.y - y);
      if (d < 22 && (!best || d < best.d)) best = { ...q, d };
    }
    return best;
  };
  canvas.addEventListener('pointermove', (e) => (canvas.style.cursor = under(e) ? 'pointer' : ''));
  canvas.addEventListener('pointerdown', (e) => {
    const q = under(e);
    if (!q || !onNote) return;
    lit = q.i;
    litAt = clock();
    onNote(q.n);
  });
  const clear = () => {
    current = -1;
    head = null;
    wrong = null;
    live = null;
    lit = -1;
    flash = null;
    scroll = 0;
    score = null;
    laid = null;
    spots = [];
  };
  return {
    /**
     * A song to show. timed: with a sweeping line. time: its time signatures ([{ t, num, den, off? }] in beats), left
     * out when the tune has none.
     */
    load(list, { timed: inTime = false, colour = '#5cc8ff', time = null } = {}) {
      notes = list.map((x) => ({ n: x.n, t: x.t, d: x.d, state: null, at: 0, marked: false }));
      free = false;
      timed = inTime;
      sections = time;
      octave = octaveFor(notes);
      gel = colour;
      clear();
    },
    /** Just play: an empty bar that fills as you go. */
    free() {
      notes = [];
      free = true;
      timed = false;
      sections = null;
      octave = FREE_OCTAVE;
      freeSeq = 0;
      clear();
    },
    add(n) {
      if (!free) return;
      for (const x of notes) x.open = false;
      notes.push({ n, t: 0, d: 0, state: 'hit', at: clock(), seq: freeSeq++, len: 0, open: true });
      // a few more than show are kept, so they can fade off to the left
      while (notes.length > FREE_MAX + 3) notes.shift();
    },
    /** Just playing: what's sounding, so the last note knows how long it was held. */
    holding(n) {
      const x = notes[notes.length - 1];
      if (!free || !x || !x.open) return;
      if (n === x.n) x.len = clock() - x.at;
      else x.open = false;
    },
    set(i, state) {
      const x = notes[i];
      if (!x) return;
      x.state = state;
      x.at = state ? clock() : 0;
    },
    mark(i) {
      if (notes[i]) notes[i].marked = true;
    },
    current(i) {
      current = i;
    },
    head(t) {
      head = t;
    },
    live(n) {
      live = n;
    },
    wrong(n) {
      wrong = { n, at: clock() };
    },
    celebrate(colour, name) {
      flash = { gel: colour, name, at: clock() };
    },
    labels(mode) {
      labels = mode;
    },
    setView,
    setSize,
    start() {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    },
    /** For the checks: what's on it. */
    peek: () => ({ free, timed, current, live, view, size, octave, spots: spots.map((q) => [Math.round(q.x), Math.round(q.y), q.n]), notes: notes.map((x) => [x.n, x.state]) }),
  };
}
