/**
 * 4.61: the lyrics while you play (highway and piano). The line being sung stands big, each word filling with
 * light for as long as it's sung and lifting while it is; the next line waits under it and moves up when its turn
 * comes. After a break in the singing, three lights count you in.
 *
 * lines: [{ t0, t1, words: [{ t, d, text, joined }] }] (joined: the next word is the rest of this one).
 */
import { h } from './ui.js';

const LEAD = 3; // seconds the line shows before its first word, after a break
const BREAK = 3.5; // a gap this long gets the lights

export function createLyricStage() {
  const el = h('div.hw-lyrics.lys', { hidden: true, 'aria-live': 'off' });
  let lines = [];
  let shown = -2;
  let from = 0; // where to look from (the song mostly runs forwards)
  let words = []; // the line on show: { t, d, el, lit, p }
  let count = null;
  let lights = [];

  const textOf = (line) => line.words.map((w, i) => w.text + (w.joined || i === line.words.length - 1 ? '' : ' ')).join('');

  function build(i) {
    const line = lines[i];
    const row = h('div.lys-now');
    words = [];
    // syllables of one word stay together, so a word never breaks across two rows
    let whole = null;
    line.words.forEach((w, k) => {
      if (!whole) row.append((whole = h('span.lys-word')));
      const lit = h('i', { text: w.text, 'aria-hidden': 'true' });
      const s = h('span.lys-syl', null, w.text, lit);
      whole.append(s);
      if (!w.joined || k === line.words.length - 1) {
        whole = null;
        row.append(' ');
      }
      words.push({ t: w.t, d: w.d, el: s, lit, p: -1 });
    });
    const gap = line.t0 - (lines[i - 1] ? lines[i - 1].t1 : -99);
    lights = gap >= BREAK ? [0, 1, 2].map(() => h('i')) : [];
    count = lights.length ? h('div.lys-count', { 'aria-hidden': 'true' }, ...lights) : null;
    const next = lines[i + 1] && lines[i + 1].t0 - line.t1 < 8 ? h('div.lys-next', { text: textOf(lines[i + 1]) }) : null;
    // straight on from the line before: it moves up into its place; after a break it fades in
    el.classList.toggle('flow', i === shown + 1 && gap < BREAK);
    el.classList.toggle('long', textOf(line).length > 44);
    el.replaceChildren(...[count, row, next].filter(Boolean));
    row.animate && el.classList.contains('flow') && !matchMedia('(prefers-reduced-motion: reduce)').matches && row.animate([{ transform: 'translateY(62%) scale(0.62)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' });
    shown = i;
  }

  return {
    el,
    set(list) {
      lines = list || [];
      shown = -2;
      from = 0;
      el.hidden = true;
      el.replaceChildren();
    },
    get lines() {
      return lines;
    },
    /** Every frame: t the picture's clock; on: false while the lyrics step aside. */
    update(t, on = true) {
      if (!on || !lines.length) return void (el.hidden || (el.hidden = true));
      if (from >= lines.length || lines[from].t0 > t) from = 0;
      while (from + 1 < lines.length && lines[from + 1].t0 <= t) from++;
      // the line stays until its last word is done; then the next one moves up, early enough to read
      let i = from;
      const gap = lines[i].t0 > t ? lines[i].t0 - t : 0;
      if (gap > LEAD) i = -1;
      else if (!gap && t > lines[i].t1 + 0.1 && lines[i + 1] && lines[i + 1].t0 - t < Math.max(2.5, LEAD)) i++;
      const line = i >= 0 ? lines[i] : null;
      if (!line || t > line.t1 + 1.2) return void (el.hidden || (el.hidden = true));
      if (el.hidden) {
        el.hidden = false;
        if (i !== shown) shown = -2;
      }
      if (i !== shown) build(i);
      if (count) {
        const left = line.t0 - t;
        lights.forEach((x, k) => x.classList.toggle('on', left <= LEAD - k && left > 0));
        count.classList.toggle('gone', left <= 0);
      }
      for (let k = 0; k < words.length; k++) {
        const w = words[k];
        const p = t <= w.t ? 0 : t >= w.t + w.d ? 1 : (t - w.t) / w.d;
        if (p === w.p) continue;
        w.p = p;
        w.lit.style.setProperty('--x', p.toFixed(3)); // how much of the word is lit (its edge is soft)
        w.el.className = p <= 0 ? 'lys-syl' : p >= 1 ? 'lys-syl sung' : w.d > 0.7 ? 'lys-syl now held' : 'lys-syl now';
      }
    },
  };
}
