/**
 * The lyrics while you play (highway and piano). One line stands up front; light runs through the word being sung, letter
 * by letter, for exactly as long as it's sung, and glows on for a moment after. A held word heats up as it's held, gold to
 * orange to pink, so its colour says how long is left (or, if you like it better, the word turns
 * gold and a bar runs under it: Lyrics light up, in the quick menu). The next line waits small underneath and moves up when its turn comes.
 * After a break in the singing, three lights count you in.
 *
 * Which line and how far is worked out from the clock alone (lyric-lines.js), so a jump, a pause, a loop or a change of
 * speed is right on the very next picture. Your own nudge (words sooner or later) is kept here and used here.
 */
import { h } from './ui.js';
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
// ------------------------------------------------------------ how they light up --
const LOOK = 'stagehand.lyricsLook';
let look = 'glow';
try {
  if (localStorage.getItem(LOOK) === 'line') look = 'line';
} catch (_) {}
export function setLyricsLook(v) {
  look = v === 'line' ? 'line' : 'glow';
  try {
    localStorage.setItem(LOOK, look);
  } catch (_) {}
}
/** Glow or Line, ready for a menu. */
export function lyricsLookRow() {
  const pick = (v, text) => h('button.lys-look', { type: 'button', role: 'radio', 'aria-checked': String(look === v), onclick: (e) => {
    setLyricsLook(v);
    for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-checked', String(b === e.currentTarget));
  } }, h('span', { class: `lys-try ${v}`, 'aria-hidden': 'true' }, h('span', { text }), h('i', { text })), h('span.lys-try-name', { text }));
  return h('div.hw-opt-group.hl-looks.lys-late', null, h('span.hw-opt-label', { text: 'Lyrics light up' }), h('div.lys-looks', { role: 'radiogroup', 'aria-label': 'How the lyrics light up' }, pick('glow', 'Glow'), pick('line', 'Line')));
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
    el.replaceChildren(...[count, row, next, rough].filter(Boolean));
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
      if (i !== shown || jump) build(i, jump);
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
