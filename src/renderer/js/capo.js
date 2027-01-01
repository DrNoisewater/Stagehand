/**
 * 4.74: songs with a capo. One place for everything the app says and draws about it.
 *
 * In a chart the fret numbers are the guitar's own (fret 5 is fret 5, capo or not) and 0 is an open string, which
 * sounds at the capo. But near the capo you play the shapes you know from a guitar without one: with a capo on 2, a G
 * is 5 4 0 0 0 5 on the guitar and 3 2 0 0 0 3 under your hand. So near it everything is counted from the capo, in the
 * capo's own copper; further up the neck the guitar's own numbers stay as they always were.
 *
 *   markCapo(tab, how)   marks each hand position near the capo (anchor.near)   fretText(f, anchor, capo)
 *   capoChord(name, frets, tab) → { shape: 'G', sounds: 'A' }
 *   capoPicture(capo, strings) → the neck with the capo on it (svg)   chordPicture(frets, fingers, opts) → a chord box (svg)
 */
import { chordName } from './polyphony.js';

export const COPPER = '#ff9a5c';
/** Hand positions up to this many frets above the capo play open-position shapes. */
const REACH = 3;
const BRIDGE = 2.5; // seconds: a short trip up the neck and back keeps the numbers as they are

/** How frets are counted with a capo on: near it, always, or never from it. */
export const COUNTS = [
  ['near', 'Near the capo', 'Chords by the capo read like the shapes you know. Up the neck, the guitar’s own frets.'],
  ['all', 'Always', 'Every fret counted from the capo, like most tabs.'],
  ['off', 'Never', 'The guitar’s own frets all the way, capo or not.'],
];

export function markCapo(tab, how = 'near') {
  const capo = (tab && tab.capo) || 0;
  const A = (tab && tab.anchors) || [];
  if (tab) tab.capoHow = how; // (the headset's copy is sent again when this changes)
  for (const a of A) a.near = capo > 0 && how !== 'off' && (how === 'all' || a.fret <= capo + REACH);
  if (!capo || how !== 'near') return tab;
  for (let i = 1; i < A.length; i++) {
    if (A[i].near || !A[i - 1].near) continue;
    let j = i;
    while (j < A.length && !A[j].near && A[j].fret <= capo + REACH + 3) j++;
    if (j < A.length && A[j].near && A[j].t - A[i].t < BRIDGE) for (; i < j; i++) A[i].near = true;
  }
  return tab;
}

/** A fret as it's shown in this hand position: counted from the capo near it, the guitar's own elsewhere. */
export const fretText = (f, anchor, capo) => (anchor && anchor.near && f > 0 ? Math.max(0, f - capo) : f);

// ------------------------------------------------------------- chord names --
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const rootOf = (name) => {
  const m = /^([A-G])([#♯b♭]?)(.*)$/.exec(String(name || '').trim());
  if (!m) return null;
  return { pc: (LETTER[m[1]] + (/[#♯]/.test(m[2]) ? 1 : m[2] ? 11 : 0)) % 12, rest: m[3] };
};
/** "G/B" two semitones up is "A/C#". */
export function moveChord(name, st) {
  return String(name || '').split('/').map((part) => {
    const r = rootOf(part);
    return r ? NAMES[(r.pc + st + 120) % 12] + r.rest : part;
  }).join('/');
}
const OPEN = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };

/**
 * The shape your hand makes and the chord you hear. Charts name capo chords either way, so the name is checked against
 * the notes: whichever it turns out to be, the other one is worked out from it.
 */
export function capoChord(name, frets, tab) {
  const capo = (tab && tab.capo) || 0;
  if (!capo || !frets) return null;
  const open = OPEN[tab.type === 'bass' || tab.strings === 4 ? 'bass' : 'guitar'];
  const tun = open.map((_, s) => Number((tab.tuning || [])[s]) || 0);
  const flat = tun[open.length - 1]; // (a guitar tuned down as a whole: its shapes keep their names)
  const midis = [];
  frets.forEach((f, s) => s < open.length && f >= 0 && midis.push(open[s] + tun[s] - flat + (f > 0 ? Math.max(0, f - capo) : 0)));
  const seen = chordName(midis);
  const given = rootOf(name);
  if (!seen && !given) return null;
  if (given) {
    const root = seen ? rootOf(seen).pc : null;
    if (root !== null && given.pc === root) return { shape: name, sounds: moveChord(name, capo) };
    if (root === null || given.pc === (root + capo) % 12) return { shape: moveChord(name, -capo), sounds: name };
  }
  return { shape: seen, sounds: moveChord(seen, capo) };
}

// --------------------------------------------------------------- pictures --
const STRING = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff'];
const DOTS = [3, 5, 7, 9, 12, 15, 17, 19, 21];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The neck with the capo clamped on it. lowTop: the low string on top, as on the highway when it's set so. */
export function capoPicture(capo, strings = 6, { off = false, lowTop = false } = {}) {
  const W = 300;
  const H = 104;
  const frets = Math.max(5, capo + 3);
  const x0 = 26;
  const fw = (W - x0 - 4) / frets;
  const y0 = 12;
  const y1 = 78;
  const at = (f) => x0 + f * fw;
  let o = `<svg class="capo-pic" viewBox="0 0 ${W} ${H}" role="img" aria-label="${off ? 'No capo' : `Capo on fret ${capo}`}"><defs><linearGradient id="cpw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b3120"/><stop offset=".5" stop-color="#2e1c11"/><stop offset="1" stop-color="#1b0f08"/></linearGradient><linearGradient id="cpc" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8f4a22"/><stop offset=".45" stop-color="#ffc298"/><stop offset="1" stop-color="#a5562a"/></linearGradient></defs>`;
  o += `<rect x="${x0}" y="${y0}" width="${W - x0}" height="${y1 - y0}" fill="url(#cpw)"/>`;
  for (const f of DOTS) if (f <= frets) for (const k of f % 12 ? [0.5] : [0.28, 0.72]) o += `<circle cx="${at(f - 0.5)}" cy="${y0 + (y1 - y0) * k}" r="4.5" fill="#e9dcc0" opacity=".8"/>`;
  for (let f = 1; f <= frets; f++) o += `<rect x="${at(f) - 1.3}" y="${y0}" width="2.6" height="${y1 - y0}" fill="#cfc4ae"/>`;
  o += `<rect x="${x0 - 6}" y="${y0 - 2}" width="7" height="${y1 - y0 + 4}" rx="1.5" fill="#f2e8d2"/>`;
  for (let s = 0; s < strings; s++) {
    const up = lowTop ? strings - 1 - s : s;
    const y = y1 - 7 - (up * (y1 - y0 - 14)) / (strings - 1);
    o += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="${STRING[s]}" stroke-width="${2.6 - s * 0.28}" opacity="${off ? 0.9 : 1}"/>`;
  }
  if (!off) {
    o += `<rect x="0" y="${y0 - 3}" width="${at(capo) - fw * 0.5}" height="${y1 - y0 + 6}" fill="#0c0906" opacity=".62"/>`;
    const cx = at(capo) - fw * 0.34;
    const cw = Math.min(16, fw * 0.5);
    o += `<rect x="${cx - cw / 2}" y="${y0 - 9}" width="${cw}" height="${y1 - y0 + 18}" rx="${cw / 2.4}" fill="#15100c" stroke="#000" stroke-width="1"/><rect x="${cx - cw / 2 + 2.5}" y="${y0 - 7}" width="${cw - 5}" height="${y1 - y0 + 14}" rx="${cw / 4}" fill="url(#cpc)"/>`;
  }
  for (let f = 1; f <= frets; f++) o += `<text x="${at(f - 0.5)}" y="${H - 6}" text-anchor="middle" font-size="${f === capo && !off ? 18 : 12}" font-weight="900" fill="${f === capo && !off ? COPPER : '#a3977f'}">${f}</text>`;
  return `${o}</svg>`;
}

/**
 * A chord box as in a songbook: low string on the left, the capo (or the nut) across the top. frets are the chart's.
 */
export function chordPicture(frets, fingers, { capo = 0, strings = 6, colors = STRING } = {}) {
  const W = 120;
  const H = 128;
  const rel = frets.slice(0, strings).map((f) => (f > 0 ? Math.max(0, f - capo) : f));
  const down = rel.filter((f) => f > 0);
  const top = Math.max(1, ...down);
  const base = top <= 4 ? 1 : Math.min(...down);
  const rows = Math.max(4, top - base + 1);
  const x0 = 20;
  const sx = (W - x0 * 2) / (strings - 1);
  const y0 = 26;
  const sy = (H - y0 - 6) / rows;
  const X = (s) => x0 + s * sx;
  let o = `<svg class="capo-box" viewBox="0 0 ${W} ${H}" aria-hidden="true"><g stroke="#f4efe4" stroke-opacity=".42" stroke-width="1.4">`;
  for (let s = 0; s < strings; s++) o += `<line x1="${X(s)}" x2="${X(s)}" y1="${y0}" y2="${y0 + rows * sy}"/>`;
  for (let r = 0; r <= rows; r++) o += `<line x1="${x0}" x2="${W - x0}" y1="${y0 + r * sy}" y2="${y0 + r * sy}"/>`;
  o += '</g>';
  if (base === 1) o += `<rect x="${x0 - 5}" y="${y0 - 5}" width="${W - x0 * 2 + 10}" height="7" rx="3" fill="${capo ? COPPER : '#f4efe4'}"/>`;
  else o += `<text x="${x0 - 6}" y="${y0 + sy * 0.64}" text-anchor="end" font-size="12" font-weight="800" fill="#f4efe4">${base}</text>`;
  const bars = new Map();
  rel.forEach((f, s) => {
    const k = fingers && fingers[s];
    if (f > 0 && k > 0) (bars.get(`${k}:${f}`) || bars.set(`${k}:${f}`, []).get(`${k}:${f}`)).push(s);
  });
  for (const [key, l] of bars) {
    if (l.length < 2) continue;
    const y = y0 + (Number(key.split(':')[1]) - base + 0.5) * sy;
    o += `<line x1="${X(l[0])}" x2="${X(l[l.length - 1])}" y1="${y}" y2="${y}" stroke="#f4cf75" stroke-opacity=".55" stroke-width="${Math.min(13, sy * 0.66)}" stroke-linecap="round"/>`;
  }
  rel.forEach((f, s) => {
    const c = colors[s] || '#fff';
    if (f < 0) o += `<path d="M${X(s) - 3.6} ${y0 - 17}l7.2 7.2m0 -7.2l-7.2 7.2" stroke="#8f8676" stroke-width="2"/>`;
    else if (f === 0) o += `<circle cx="${X(s)}" cy="${y0 - 13}" r="4.2" fill="none" stroke="${c}" stroke-width="2.4"/>`;
    else {
      const y = y0 + (f - base + 0.5) * sy;
      const k = fingers && fingers[s] > 0 ? fingers[s] : '';
      o += `<circle cx="${X(s)}" cy="${y}" r="7.4" fill="${c}" stroke="#14100b" stroke-width="1.2"/>${k ? `<text x="${X(s)}" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="900" fill="${s === 1 || s === 3 || s === 4 ? '#14100b' : '#fff'}">${esc(k)}</text>` : ''}`;
    }
  });
  return `${o}</svg>`;
}
