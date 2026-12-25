/**
 * How the lyrics look: the colour sets, the letterings, sizes and places, and what's saved of your choice.
 * The default is exactly the look in v3.css, so it sets nothing. Pure (no page needed): lyricstage.js puts it
 * on the words, lyriclook.js is the window where you choose, test/lyrics.test.mjs checks it.
 */

/**
 * The colour sets. colors: a word being sung, held, and held longest. plain: words still to come (left out: white).
 * words: each word takes the next of these. Add a set here and it shows up in the window.
 */
export const SETS = [
  { id: 'gold', name: 'Gold Record', colors: ['#ffc648', null, '#ff4f9a'] },
  { id: 'cold', name: 'Frozen Encore', colors: ['#6fd3ff', '#7d9bff', '#c58bff'] },
  { id: 'green', name: 'Green Room', colors: ['#7dee8a', '#34e6c3', '#d9ff5c'] },
  { id: 'violet', name: 'Velvet Cape', colors: ['#c9a0ff', '#e77dff', '#ff6fc0'] },
  { id: 'red', name: 'Amp on Fire', colors: ['#ff9155', '#ff6257', '#ff5d8f'] },
  { id: 'eleven', name: 'Up to Eleven', plain: '#b9c0d2', colors: ['#ffffff', '#fff0b8', '#ffd23f'] },
  { id: 'lasers', name: 'Laser Budget', colors: ['#ff6b6b', '#ffc648', '#7dee8a'], words: [['#ff6b6b', '#ff5d8f', '#ff6fc0'], ['#ffa24a', '#ffc648', '#ffe36e'], ['#e8f55c', '#b8f05c', '#7dee8a'], ['#5fe6c0', '#54dcf0', '#6fc0ff'], ['#8fa8ff', '#b294ff', '#d98aff']] },
];

/** The letterings. family: '' is the app's own, as it has always been. scale: small faces are set a bit larger. */
export const FONTS = [
  { id: 'stage', name: 'Stagehand', family: '' },
  { id: 'arena', name: 'Arena', family: "'Archivo'", weight: 900, stretch: '75%', upper: true },
  { id: 'setlist', name: 'Setlist', family: "'Typewriter Stagehand'", weight: 700, scale: 0.92 },
  { id: 'poster', name: 'Gig Poster', family: "'Alfa Slab Stagehand'", weight: 400 },
  { id: 'spray', name: 'Spray Paint', family: "'Knewave Stagehand'", weight: 400 },
  { id: 'napkin', name: 'Bar Napkin', family: "'Gochi Stagehand'", weight: 400, scale: 1.14 },
];

export const SIZES = [['s', 'Small', 0.8], ['m', 'Normal', 1], ['l', 'Large', 1.25], ['xl', 'Very large', 1.55]];
export const PLACES = [['left', 'Left'], ['centre', 'Centred']];
export const DEFAULTS = Object.freeze({ set: 'gold', own: Object.freeze(['#ffc648', '#ff8a3d', '#ff4f9a']), font: 'stage', size: 'm', place: 'left', next: true });

// ------------------------------------------------------------ colour sums --
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
export const mixHex = (a, b, p) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * p));
const light = (h) => {
  const [r, g, b] = rgb(h).map((v) => ((v /= 255), v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** How well a colour stands out on the dark patch behind the words (1 to about 20; 4.5 and up reads well). */
export const standsOut = (c) => (light(c) + 0.05) / (light('#05060a') + 0.05);
/** A picked colour too dark to read is lightened until it reads. */
export function readable(c) {
  let out = c;
  for (let p = 0.1; standsOut(out) < 4.5 && p <= 1; p += 0.1) out = mixHex(c, '#ffffff', p);
  return out;
}
const isColour = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

/** Whatever was saved, made safe: anything missing or odd is the default. */
export function cleanStyle(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const one = (v, ids, d) => (ids.includes(v) ? v : d);
  return {
    set: one(s.set, [...SETS.map((x) => x.id), 'own'], DEFAULTS.set),
    own: DEFAULTS.own.map((d, i) => (Array.isArray(s.own) && isColour(s.own[i]) ? s.own[i].toLowerCase() : d)),
    font: one(s.font, FONTS.map((x) => x.id), DEFAULTS.font),
    size: one(s.size, SIZES.map((x) => x[0]), DEFAULTS.size),
    place: one(s.place, PLACES.map((x) => x[0]), DEFAULTS.place),
    next: s.next !== false,
  };
}

export const setOf = (style) => (style.set === 'own' ? { id: 'own', name: 'Your own', colors: style.own.map(readable) } : SETS.find((x) => x.id === style.set) || SETS[0]);

const NAMES = ['--ly-core1', '--ly-core2', '--ly-core3', '--ly-halo1', '--ly-halo2', '--ly-halo3', '--ly-far1', '--ly-far2', '--ly-far3', '--ly-now', '--ly-word', '--ly-bar'];
/** The colours as v3.css's own names, for three picks. A null in the middle: halfway between the other two. */
export function colourVars([a, b, c]) {
  const mid = b || mixHex(a, c, 0.5);
  const v = [mixHex(a, '#ffffff', 0.72), mixHex(mid, '#ffffff', 0.76), mixHex(c, '#ffffff', 0.82), a, mid, c, mixHex(a, mid, 0.5), mixHex(mid, '#000000', 0.14), mixHex(c, '#000000', 0.14), a, mixHex(a, '#ffffff', 0.38), `${mid}99`];
  return Object.fromEntries(NAMES.map((n, i) => [n, v[i]]));
}
export const COLOUR_NAMES = [...NAMES, '--ly-plain'];

/** The swatch: still to come, sung, held, held longest. */
export function swatch(set) {
  const stops = set.words ? [set.plain || '#eef1f8', ...set.words.map((w) => w[1])] : [set.plain || '#eef1f8', set.colors[0], set.colors[1] || mixHex(set.colors[0], set.colors[2], 0.5), set.colors[2]];
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

// ------------------------------------------------------------ what's saved --
const KEY = 'stagehand.lyricsStyle';
const LOOK = 'stagehand.lyricsLook';
let style = cleanStyle(null);
let look = 'glow';
try {
  if (localStorage.getItem(LOOK) === 'line') look = 'line';
  style = cleanStyle(JSON.parse(localStorage.getItem(KEY) || 'null'));
} catch (_) {}
let version = 1; // goes up with every change, so the words know to dress again
const heard = new Set();
const tell = () => {
  version++;
  for (const f of heard) f();
};
export const lyricStyle = () => style;
export const lyricsLook = () => look;
export const styleVersion = () => version;
/** fn after every change; gives back the way to stop. */
export const onLyricStyle = (fn) => (heard.add(fn), () => heard.delete(fn));
export function setLyricStyle(patch) {
  style = cleanStyle({ ...style, ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(style));
  } catch (_) {}
  tell();
}
export function setLyricsLook(v) {
  look = v === 'line' ? 'line' : 'glow';
  try {
    localStorage.setItem(LOOK, look);
  } catch (_) {}
  tell();
}
export function resetLyricStyle() {
  setLyricStyle(cleanStyle(null));
  setLyricsLook('glow');
}
/** A font that has just arrived changes how wide the words are. */
export const fontArrived = () => tell();

// ------------------------------------------------------------ words for the preview --
/** Written for Stagehand, for when no song of yours has words to show. */
export const SONGBOOK = [
  ['I sold my bed to buy a louder amp', 'Now I sleep upon a throne of cables', 'And I have never been this happy'],
  ['Tune that last string, wizard of the garage', 'The neighbours are knocking right on the beat', 'So hand them a tambourine and begin'],
  ['My fingers hurt, my heart is doing fine', 'Three wrong notes and one that shook the sky', 'I will be playing that one all night'],
];

/** A songbook verse as timed lines, the last word of each held long. */
export function songbookLines(verse) {
  let t = 1;
  return verse.map((text, k) => {
    const words = text.split(' ').map((w, i, all) => {
      const d = i === all.length - 1 ? (k === verse.length - 1 ? 2.6 : 1.5) : 0.22 + Math.min(0.3, w.length * 0.045);
      const word = { t, d, text: w, joined: false };
      t += d + 0.04;
      return word;
    });
    const line = { t0: words[0].t, t1: t - 0.04, words };
    t += 0.35;
    return line;
  });
}

const FILLER = /^(o+h*|a+h*|u+h+|wo+a*h*|whoa+|yea*h*|na+|la+|da+|du+h*|he+y+|ha+|mm+|hm+|ay+|eh+|sh+a+)$/i;
/** The two or three lines of a song that say the most. null: nothing but "oh oh" (or nothing at all). */
export function bestLines(lines) {
  const real = (l) => l.words.map((w) => w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).filter((w) => w && !FILLER.test(w.replace(/-/g, '')));
  let best = null;
  let top = 0;
  for (let i = 0; i < (lines || []).length; i++) {
    const run = [lines[i]];
    while (run.length < 3 && lines[i + run.length] && lines[i + run.length].t0 - run[run.length - 1].t1 < 4) run.push(lines[i + run.length]);
    if (run.length < 2) continue;
    const words = run.flatMap(real);
    const all = run.reduce((n, l) => n + l.words.length, 0);
    const score = (new Set(words).size * words.length) / all + (run.length === 3 ? 1 : 0) - (run.some((l) => real(l).length < 2) ? 6 : 0);
    if (score > top) (top = score), (best = run);
  }
  if (!best) return null;
  // (a copy, from 1 s, so the last word can be held long enough to show how it heats up)
  const from = best[0].t0 - 1;
  const out = best.map((l) => ({ t0: l.t0 - from, t1: l.t1 - from, words: l.words.map((w) => ({ ...w, t: w.t - from })) }));
  const end = out[out.length - 1];
  const last = end.words[end.words.length - 1];
  last.d = Math.max(2.2, last.d);
  end.t1 = last.t + last.d;
  return out;
}
