/**
 * The words' clockwork and their look. Which line is up, and how far each word has got; and how it's all to look, as
 * picked on the computer (renderer/js/lyric-style.js): the light or the line, the colours, the lettering and the size.
 * The computer says it in plain numbers; anything missing or odd is the look the headset always had (an older Stagehand
 * says nothing at all). Pure sums, but for loadLetters: test/companion-feel.test.mjs, test/lyrics.test.mjs.
 */
export const LEAD = 3; // seconds before a line that it's shown
const BREAK = 3.5; // a silence this long: three lights count you in
/** When a line's last word is over. */
export const endOf = (line) => line[line.length - 1][0] + line[line.length - 1][1];
/** Which line shows at t (or -1), and how long until it starts: the same rules as lineAt in lyric-lines.js. Pure. */
export function lineAt(lines, t) {
  let a = 0;
  let b = lines ? lines.length : 0;
  if (!b || !Number.isFinite(t)) return { i: -1, wait: 0 };
  const start = (k) => lines[k][0][0];
  const end = (k) => endOf(lines[k]);
  while (a < b) {
    const mid = (a + b) >> 1;
    if (start(mid) <= t) a = mid + 1;
    else b = mid;
  }
  const i = a - 1; // the last one that has begun
  const n = i + 1;
  if (n < lines.length && start(n) - t < LEAD && (i < 0 || t > end(i) + 0.1)) return { i: n, wait: start(n) - t, rest: i < 0 || start(n) - end(i) >= BREAK };
  return i < 0 || t > end(i) + 1.2 ? { i: -1, wait: 0 } : { i, wait: 0 };
}

/**
 * Where a line's syllables are when it's t: into out (four numbers each): how much of it has been sung (0 to 1), how
 * bright its light is (1 while its word is sung, then going out), how far it has gone grey (0 to 1), and its word's
 * number in the line. The clock alone says it, so a jump or a loop is right on the very next picture. Pure.
 */
export const AFTER = 0.7; // seconds the light takes to go out
export function wordsAt(line, t, out, after = AFTER) {
  let word = 0;
  for (let j = 0; j < line.length; word++) {
    let to = j;
    while (line[to][3] && to + 1 < line.length) to++;
    const end = line[to][0] + line[to][1];
    const on = t >= line[j][0] && t < end;
    const gone = t < end ? 0 : Math.min(1, (t - end) / after);
    for (; j <= to; j++) {
      const w = line[j];
      const p = t < w[0] ? 0 : t >= w[0] + w[1] ? 1 : (t - w[0]) / w[1];
      out[j * 4] = p;
      out[j * 4 + 1] = p <= 0 ? 0 : on ? 1 : 1 - gone;
      out[j * 4 + 2] = gone;
      out[j * 4 + 3] = word;
    }
  }
  return word;
}

// the twelve colours a look is made of, in this order (v3.css's own names): the letters lit, the light round them, the
// light further out (each: sung, held, held longest), then a word being sung, a word nearly sung, and the bar under it
const GOLD = ['#fff3cf', '#ffead9', '#ffe1ee', '#ffc648', '#ff8c6f', '#ff4f9a', '#ff9d2e', '#f16259', '#e0218a', '#ffc648', '#ffd98a', '#ff9d2e'];
export const TODAY = Object.freeze({ glow: false, plain: null, sets: [GOLD], font: 'stage', scale: 1, size: 1, next: true });

// how each lettering is written: the font's name, how heavy, all capitals, how narrow
const LETTERS = {
  stage: { family: 'Archivo', weight: 640 },
  arena: { family: 'Archivo', weight: 900, upper: true, narrow: 0.8 },
  setlist: { weight: 700 },
  poster: { weight: 400 },
  spray: { weight: 400 },
  napkin: { weight: 400 },
};

const isColour = (c) => typeof c === 'string' && /^#[0-9a-f]{6}/i.test(c);
const num = (v, lo, hi, or) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or);
/** What the computer said (state.ly), made safe. */
export function cleanLook(raw) {
  if (!raw || typeof raw !== 'object') return TODAY;
  const sets = (Array.isArray(raw.sets) ? raw.sets : []).filter((s) => Array.isArray(s) && s.length === 12 && s.every(isColour)).slice(0, 8);
  return {
    glow: raw.look !== 'line',
    plain: isColour(raw.plain) ? raw.plain : null,
    sets: sets.length ? sets : [GOLD],
    font: LETTERS[raw.font] ? raw.font : 'stage',
    scale: num(raw.scale, 0.7, 1.4, 1),
    size: num(raw.size, 0.6, 1.8, 1),
    next: raw.next !== false,
  };
}

// ---- colours: mixed the way the page mixes them (oklab), so a held word heats up through the same colours
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export function toLab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0249155 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** Colour a on its way to b, k of the way (0 to 1): screen colours (0 to 1) into out[at…]. */
export function mixLab(a, b, k, out, at) {
  const L = a[0] + (b[0] - a[0]) * k;
  const A = a[1] + (b[1] - a[1]) * k;
  const B = a[2] + (b[2] - a[2]) * k;
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const put = (i, v) => (out[at + i] = Math.max(0, Math.min(1, srgb(Math.max(0, v)))));
  put(0, 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  put(1, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  put(2, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
}
/** How hot a word's light is, 0 to 1, p of the way through it: a word held for a second and a half goes all the way. */
export const heatOf = (d, p) => Math.max(0, Math.min(1, (d - 0.35) / 1.15)) * Math.max(0, Math.min(1, p));

/** A look (from cleanLook) ready to draw with: every colour worked out once. key: changes when the letters have to be drawn again. */
export function readyLook(look) {
  return { ...look, labs: look.sets.map((s) => s.map(toLab)), white: toLab(look.plain || (look.glow ? '#eef1f8' : '#ffffff')), key: `${look.font}|${look.scale}|${loaded.has(look.font)}` };
}

// ---- the letterings: Archivo is always there; the others come along in lyricfonts.js, the first time they're picked
const loaded = new Map([['stage', "Archivo, system-ui, sans-serif"], ['arena', "Archivo, system-ui, sans-serif"]]);
const coming = new Set();
/** Gets a lettering, once. done() when it's there. (It can't be had: the words stay in Stagehand's own.) */
export function loadLetters(font, done) {
  if (loaded.has(font) || coming.has(font) || !LETTERS[font]) return;
  coming.add(font);
  (async () => {
    const { FONTS } = await import('./lyricfonts.js');
    const [name, text] = FONTS[font];
    const bin = atob(text);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const face = new FontFace(name, bytes.buffer, { weight: String(LETTERS[font].weight) });
    document.fonts.add(await face.load());
    loaded.set(font, `'${name}', Archivo, sans-serif`);
    done();
  })().catch(() => {});
}
/** → { font (for a canvas, at px), upper, narrow (how much the letters are pressed together) } */
export function lettersOf(look, px) {
  const l = LETTERS[look.font] || LETTERS.stage;
  const have = loaded.get(look.font);
  return { font: `${have ? l.weight : 640} ${Math.round(px * (have ? look.scale : 1))}px ${have || loaded.get('stage')}`, upper: !!l.upper, narrow: l.narrow || 1 };
}
