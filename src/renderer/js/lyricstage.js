/**
 * The lyrics while you play (highway and piano). One line stands up front; light runs through the word being sung, letter
 * by letter, for exactly as long as it's sung, and glows on for a moment after. A held word heats up as it's held, gold to
 * orange to pink, so its colour says how long is left (or, if you like it better, the word turns
 * gold and a bar runs under it: Line, in the Lyrics window). The next line waits small underneath and moves up when its turn comes.
 * After a break in the singing, three lights count you in.
 *
 * Which line and how far is worked out from the clock alone (lyric-lines.js), so a jump, a pause, a loop or a change of
 * speed is right on the very next picture. Your own nudge (words sooner or later) is kept here and used here.
 */
import { h, icon } from './ui.js';
import { lyricStyle, lyricsLook, styleVersion, setOf, colourVars, COLOUR_NAMES, FONTS, SIZES, fontArrived } from './lyric-style.js';
import { lyricLines, checkLyrics, lineAt, sungPart, textOf, wordsTime, clampLate, LEAD, BREAK, LATE_MAX, LATE_STEP } from './lyric-lines.js';

export { lyricLines, checkLyrics };

// ------------------------------------------------------------ your nudge --
const KEY = 'stagehand.lyricsLate';
let late = 0;
try {
  late = clampLate(localStorage.getItem(KEY));
} catch (_) {}
/** How much later the words come than the song's own times, in ms (less than 0: sooner). For the headset too. */
export const lyricsLate = () => late;
export function setLyricsLate(ms) {
  late = clampLate(ms);
  try {
    if (late) localStorage.setItem(KEY, String(late));
    else localStorage.removeItem(KEY);
  } catch (_) {}
}
/**
 * How hot a word's light is, 0 (gold) to 1 (pink), `p` of the way through it. A word held for a second and a half or
 * more goes all the way; a quick one stays gold (else every short word would flash through the colours).
 */
export const heatOf = (d, p) => Math.max(0, Math.min(1, (d - 0.35) / 1.15)) * Math.max(0, Math.min(1, p));

const lateText = (ms) => (ms ? `${Math.abs(ms)} ms ${ms > 0 ? 'later' : 'sooner'}` : 'In time');

/** The Words timing slider, ready for a menu. lines: the song's, to say when its own times are rough. */
export function lyricsTimingRow(lines) {
  const say = h('b.lys-late-say', { text: lateText(late) });
  const r = h('input', { type: 'range', min: String(-LATE_MAX), max: String(LATE_MAX), step: String(LATE_STEP), value: String(late), 'aria-label': 'Words sooner or later', 'aria-valuetext': lateText(late) });
  const zero = h('button', { type: 'button', text: 'Reset', hidden: !late });
  const set = (ms) => {
    setLyricsLate(ms);
    r.value = String(late);
    r.setAttribute('aria-valuetext', lateText(late));
    say.textContent = lateText(late);
    zero.hidden = !late;
  };
  r.oninput = () => set(r.value);
  r.ondblclick = zero.onclick = () => set(0);
  return h('div.hw-opt-group.hl-looks.lys-late', null, h('span.hw-opt-label', { text: 'Words timing' }), h('div.lys-late-row', null, h('span', { text: 'Sooner' }), r, h('span', { text: 'Later' })), h('div.lys-late-row', null, say, zero),
    h('small', { text: lines && lines.rough ? `${lines.rough}, so some may still be off.` : 'If the words are always early or late on your speakers or TV, move them here.' }));
}

// ------------------------------------------------------------ dressing the words --
/** Your colours, lettering, size and place on the words' box. The default look sets nothing at all. */
function dress(el) {
  const s = lyricStyle();
  const set = setOf(s);
  for (const n of COLOUR_NAMES) el.style.removeProperty(n);
  if (set.id !== 'gold') for (const [n, v] of Object.entries(colourVars(set.colors))) el.style.setProperty(n, v);
  if (set.plain) el.style.setProperty('--ly-plain', set.plain);
  const f = FONTS.find((x) => x.id === s.font);
  const scale = SIZES.find((x) => x[0] === s.size)[2] * (f.scale || 1);
  if (scale === 1) el.style.removeProperty('--ly-size');
  else el.style.setProperty('--ly-size', String(scale));
  const data = { set: set.id === 'gold' ? '' : set.id, font: f.family ? f.id : '', big: scale > 1 ? 'y' : '', place: s.place === 'centre' ? 'centre' : '', next: s.next ? '' : 'off' };
  for (const [k, v] of Object.entries(data)) {
    if (v) el.dataset[k] = v;
    else delete el.dataset[k];
  }
  el.style.setProperty('--ly-font', f.family ? `${f.family}, var(--font)` : 'var(--font)');
  el.style.setProperty('--ly-weight', String(f.weight || 640));
  el.style.setProperty('--ly-stretch', f.stretch || '100%');
  el.style.setProperty('--ly-case', f.upper ? 'uppercase' : 'none');
  if (f.family && document.fonts && !document.fonts.check(`${f.weight} 20px ${f.family}`)) document.fonts.load(`${f.weight} 20px ${f.family}`).then(fontArrived, () => {});
  return set;
}

// ------------------------------------------------------------ the line itself --
export function createLyricStage() {
  const el = h('div.hw-lyrics.lys', { hidden: true, 'aria-live': 'off' });
  let lines = [];
  let shown = -1; // the line that's built
  let last = NaN; // the song's moment in the picture before
  let words = []; // the line on show, by syllable: { w, el, bar, lit, p }
  let wholes = []; // and by whole word: { el, from, to, on }
  let row = null;
  let next = null;
  let count = null;
  let lights = [];
  let room = 0; // the window's width the line was fitted for
  let dressed = 0; // the version of your look that's on
  let set = null;

  /** jump: it's just there; otherwise it moves up (flow) or, after a break, fades in. */
  function build(i, jump) {
    const line = lines[i];
    row = h('div.lys-now');
    words = [];
    wholes = [];
    let whole = null; // (the bars of a word's syllables stay until the whole word is done)
    line.words.forEach((w, k) => {
      if (!whole) {
        wholes.push((whole = { el: h('span.lys-word'), from: w.t, to: 0, on: false }));
        // (a set of many colours: each word takes the next one)
        if (set && set.words) for (const [n, v] of Object.entries(colourVars(set.words[(i + wholes.length - 1) % set.words.length]))) whole.el.style.setProperty(n, v);
        row.append(whole.el);
      }
      const bar = h('i', { 'aria-hidden': 'true' });
      // the same letters in light, over the plain ones: seen only as far as the word has been sung (--p)
      const lit = h('b', { 'aria-hidden': 'true', text: w.text });
      const s = h('span.lys-syl', null, w.text, lit, bar);
      whole.el.append(s);
      whole.to = w.t + w.d;
      words.push({ w, el: s, bar, lit, p: -1 });
      if (!w.joined || k === line.words.length - 1) {
        whole = null;
        row.append(' ');
      }
    });
    const gap = line.t0 - (i ? lines[i - 1].t1 : -99);
    lights = gap >= BREAK ? [0, 1, 2].map(() => h('i')) : [];
    count = lights.length ? h('div.lys-count', { 'aria-hidden': 'true' }, ...lights) : null;
    const after = lines[i + 1];
    next = after && after.t0 - line.t1 < 8 ? h('div.lys-next', { text: textOf(after.words) }) : null;
    // said once, with the first line
    const rough = i === 0 && lines.rough ? h('div.lys-rough', { text: lines.rough }) : null;
    const flow = !jump && i === shown + 1 && gap < BREAK;
    el.classList.toggle('fade', !jump && !flow);
    el.replaceChildren(...[count, row, next, rough, el.querySelector(':scope > .lys-tag')].filter(Boolean));
    if (flow && row.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) row.animate([{ transform: 'translateY(38%)', opacity: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 120, easing: 'ease-out' });
    shown = i;
    room = 0;
  }

  /** One line stays one line: a long one is set a little smaller. */
  function fit() {
    room = innerWidth;
    for (const x of [row, next]) {
      if (!x) continue;
      x.style.removeProperty('--fit');
      const k = x.clientWidth / Math.max(1, x.scrollWidth);
      if (k < 1) x.style.setProperty('--fit', Math.max(0.5, k * 0.995).toFixed(3));
    }
  }

  const hide = () => {
    el.classList.remove('over');
    el.closest('.highway')?.classList.remove('hw-lys-over');
    el.hidden = true;
    shown = -1;
  };

  return {
    el,
    set(list) {
      lines = list || [];
      last = NaN;
      hide();
      el.replaceChildren();
    },
    get lines() {
      return lines;
    },
    /** Every picture. clock: the song's moment in it; on: false while the lyrics step aside; speed: the practice speed. */
    update(clock, on = true, speed = 1) {
      const t = wordsTime(clock, late, speed);
      const jump = !(t > last - 0.05 && t - last < 0.4); // (a seek, a loop's start, or the first picture)
      last = t;
      const { i, wait } = on ? lineAt(lines, t) : { i: -1, wait: 0 };
      if (i < 0) return void (el.hidden || hide());
      // after a jump the line is made afresh, so nothing fades over from where the song was
      const fresh = dressed !== styleVersion();
      if (fresh) (dressed = styleVersion()), (set = dress(el));
      if (i !== shown || jump || fresh) build(i, jump || fresh);
      const look = lyricsLook();
      if (el.dataset.look !== look) {
        el.dataset.look = look;
        for (const x of words) x.p = -1;
      }
      el.hidden = false;
      if (count) {
        lights.forEach((x, k) => x.classList.toggle('on', wait > 0 && wait <= LEAD - k));
        count.classList.toggle('gone', wait <= 0);
      }
      for (const x of words) {
        const p = sungPart(x.w, t);
        const is = p >= 1 ? 'lys-syl sung' : t >= x.w.t ? 'lys-syl now' : 'lys-syl';
        if (x.is !== is) x.el.className = x.is = is;
        if (p !== x.p) {
          x.p = p;
          if (look === 'line') x.bar.style.transform = `scaleX(${p.toFixed(3)})`;
          else {
            x.el.style.setProperty('--p', p.toFixed(3));
            x.el.style.setProperty('--heat', `${Math.round(heatOf(x.w.d, p) * 100)}%`);
          }
        }
      }
      for (const x of wholes) {
        const now = t >= x.from && t < x.to;
        if (now !== x.on) x.el.classList.toggle('on', (x.on = now));
      }
      if (room !== innerWidth) fit(); // (last: measuring earlier would make the words fade in from how they were made)
    },
  };
}

// ------------------------------------------------------------ a click on the words --
/**
 * While the mouse is over the words on the highway they're outlined, with "Change the look"; a click opens the window.
 * The words never catch the mouse themselves: the highway underneath is asked whether the pointer is over them, so
 * nothing else there is in the way, and anything lying on top of them wins.
 */
export function watchLyricClicks(root, el, canvases, open) {
  const tag = h('span.lys-tag', { 'aria-hidden': 'true', html: `${icon('edit')}<span>Change the look</span>` });
  let down = null;
  const over = (e) => {
    if (el.hidden || !canvases.includes(e.target) || root.classList.contains('hw-quiet')) return false;
    const lines = el.querySelectorAll('.lys-word, .lys-next');
    if (!lines.length) return false;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const x of lines) {
      const q = x.getBoundingClientRect();
      if (!q.width) continue;
      (l = Math.min(l, q.left)), (t = Math.min(t, q.top)), (r = Math.max(r, q.right)), (b = Math.max(b, q.bottom));
    }
    return e.clientX >= l - 10 && e.clientX <= r + 10 && e.clientY >= t - 8 && e.clientY <= b + 8;
  };
  const show = (on) => {
    if (on && tag.parentNode !== el) el.append(tag);
    el.classList.toggle('over', on);
    root.classList.toggle('hw-lys-over', on);
  };
  root.addEventListener('pointermove', (e) => {
    const on = !e.buttons && over(e);
    if (on || el.classList.contains('over')) show(on);
  });
  root.addEventListener('pointerleave', () => show(false));
  root.addEventListener('pointerdown', (e) => (down = e.button === 0 && over(e) ? [e.clientX, e.clientY] : null), true);
  root.addEventListener('click', (e) => {
    const was = down;
    down = null;
    if (!was || Math.hypot(e.clientX - was[0], e.clientY - was[1]) > 6 || !over(e)) return;
    show(false);
    open();
  });
}
