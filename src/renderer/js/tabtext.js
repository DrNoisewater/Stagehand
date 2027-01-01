/**
 * 4.74: a part, or a stretch of it, as plain text tab: high string on top, bar lines, chord names above, the tuning and
 * capo in the heading. No page code, so a test can read it.
 */
import { capoChord } from './capo.js';

const NAMES = { 4: ['G', 'D', 'A', 'E'], 6: ['e', 'B', 'G', 'D', 'A', 'E'] };

/** What's written on the string for one note. */
function cell(n, fret) {
  let t = n.mute ? 'x' : n.harmonic ? `<${fret(n.f)}>` : String(fret(n.f));
  if (n.hammerOn) t = `h${t}`;
  else if (n.pullOff) t = `p${t}`;
  else if (n.tap) t = `t${t}`;
  if (n.bend) t += 'b';
  const to = n.slideTo !== undefined ? n.slideTo : n.slideUnpitchTo;
  if (to !== undefined) t += `${to > n.f ? '/' : '\\'}${fret(to)}`;
  if (n.vibrato) t += '~';
  return t;
}

/** Bar start times, from the beats. The lead-in counts as part of the first bar. */
export function barTimes(tab, end = 0) {
  const bars = (tab.beats || []).filter((b) => b.m >= 0).map((b) => b.t);
  if (!bars.length) bars.push(tab.beats && tab.beats.length ? tab.beats[0].t : 0);
  const last = Math.max(end, tab.length || 0);
  if (last > bars[bars.length - 1] + 0.05) bars.push(last);
  else if (bars.length < 2) bars.push(bars[0] + 2);
  return bars;
}

/** The chord's name as the tab shows it: the shape under your hand near the capo. */
export function chordText(tab, index, shapes = true) {
  const c = (tab.chords || [])[index];
  if (!c) return { name: '', sounds: '' };
  const capo = tab.capo || 0;
  const near = capo > 0 && (c.frets || []).every((f) => f <= 0 || f <= capo + 3);
  const both = capo ? capoChord(c.name, c.frets, tab) : null;
  if (!both) return { name: c.name || '', sounds: '' };
  if (near && shapes) return { name: both.shape, sounds: both.sounds };
  return { name: both.sounds, sounds: '' };
}

export function tabText(tab, { from = 0, to = Infinity, fromCapo = true, title = '', artist = '', tuning = '', width = 78 } = {}) {
  const strings = tab.strings === 4 ? 4 : 6;
  const capo = tab.capo || 0;
  const fret = (f) => (fromCapo && capo && f > 0 ? Math.max(0, f - capo) : f);
  const events = (tab.notes || []).map((n) => ({ ...n }));
  const chordAt = new Map();
  let prev = null;
  for (const ce of tab.chordEvents || []) {
    for (const s of ce.strings) events.push({ ...s, t: ce.t });
    const first = !prev || prev.chord !== ce.chord || ce.t - prev.t >= 2.5;
    if (first || (ce.t >= from && (!prev || prev.t < from))) chordAt.set(ce.t, chordText(tab, ce.chord, fromCapo).name);
    prev = ce;
  }
  const head = [];
  if (title) head.push(`${title}${artist ? ` - ${artist}` : ''}`);
  const line = [tab.name, tuning && `Tuning: ${tuning}`, capo && `Capo ${capo}`].filter(Boolean).join('  |  ');
  if (line) head.push(line);
  if (capo) head.push(fromCapo ? 'Fret numbers are counted from the capo.' : 'Fret numbers are the guitar’s own.');

  const bars = barTimes(tab, Number.isFinite(to) ? to : 0);
  const blocks = [];
  for (let b = 0; b < bars.length - 1; b++) {
    const a = b === 0 ? Math.min(0, bars[0]) : bars[b];
    const z = bars[b + 1];
    if (z <= from + 0.01 || a >= to - 0.01) continue;
    const here = events.filter((n) => n.t >= a && n.t < z && n.t >= from - 0.01 && n.t < to - 0.01);
    const times = [...new Set(here.map((n) => n.t))].sort((x, y) => x - y);
    const step = (z - bars[b]) / 16;
    const rows = Array.from({ length: strings }, () => '-');
    let names = ' ';
    for (let i = 0; i < times.length; i++) {
      const at = times[i];
      const cells = Array.from({ length: strings }, () => '');
      for (const n of here) if (n.t === at && n.s >= 0 && n.s < strings) cells[n.s] = cell(n, fret);
      const gap = Math.max(1, Math.min(8, Math.round(((i + 1 < times.length ? times[i + 1] : z) - at) / step)));
      const name = chordAt.get(at) || '';
      const len = Math.max(1, ...cells.map((c) => c.length));
      let w = len + gap;
      if (name) {
        while (names.length < rows[0].length) names += ' ';
        if (names.length > rows[0].length && names[names.length - 1] !== ' ') names += ' ';
        names += name;
        w = Math.max(w, names.length - rows[0].length + 1);
      }
      for (let s = 0; s < strings; s++) rows[s] += cells[s].padEnd(w, '-');
    }
    if (!times.length) for (let s = 0; s < strings; s++) rows[s] += '-'.repeat(8);
    const len = rows[0].length;
    blocks.push({ bar: b + 1, rows, names: names.padEnd(len).slice(0, Math.max(len, names.trimEnd().length)) });
  }

  const out = [head.join('\n')];
  const label = NAMES[strings];
  let i = 0;
  while (i < blocks.length) {
    let len = 2;
    let j = i;
    while (j < blocks.length && (j === i || len + blocks[j].rows[0].length + 1 <= width)) len += blocks[j++].rows[0].length + 1;
    const part = blocks.slice(i, j);
    const names = `  ${part.map((p) => `${p.names} `).join('')}`.trimEnd();
    const lines = label.map((n, row) => {
      const s = strings - 1 - row; // high string on top, as tabs are written
      return `${n}|${part.map((p) => `${p.rows[s]}|`).join('')}`;
    });
    out.push([`Bar ${part[0].bar}`, ...(names ? [names] : []), ...lines].join('\n'));
    i = j;
  }
  if (!blocks.length) out.push('Nothing to play here.');
  return `${out.filter(Boolean).join('\n\n')}\n`;
}
