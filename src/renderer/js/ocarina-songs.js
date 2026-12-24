/**
 * The ocarina's songs. The Zelda ones are the short tunes you play in the games, on the same five notes the games
 * use (their buttons in brackets): D (A), F (▼), A (►), B (◄), high D (▲). The others are old folk tunes.
 *
 * A note is written as its name on a 12-hole alto C ocarina, then its length in beats: "B5:2". Other ocarinas use the
 * same fingers and sound higher or lower (KEYS in ocarina.js). A rest is "-:1".
 */
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'F#5' → 78 */
export function midiOf(name) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) return null;
  return 12 * (Number(m[3]) + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
/** The games' buttons and the note each one plays. */
export const BUTTONS = { a: 74, d: 77, r: 81, l: 83, u: 86 };
/** What a button looks like on the music bar: midi → { id, mark, name }. */
export const BUTTON_AT = {
  74: { id: 'a', mark: 'A', name: 'A' },
  77: { id: 'd', mark: '▼', name: 'C down' },
  81: { id: 'r', mark: '►', name: 'C right' },
  83: { id: 'l', mark: '◄', name: 'C left' },
  86: { id: 'u', mark: '▲', name: 'C up' },
};

/** "l:2 u:1" or "B5:2 -:1" → [{ n: midi, t: beat it starts on, d: beats }] */
export function readTune(text) {
  const out = [];
  let t = 0;
  for (const part of text.trim().split(/\s+/)) {
    const [name, len] = part.split(':');
    const d = Number(len || 1);
    const n = name === '-' ? null : (BUTTONS[name] ?? midiOf(name));
    if (n !== null) out.push({ n, t, d });
    t += d;
  }
  return out;
}

export const SHELVES = [
  ['first', 'First steps'],
  ['oot', 'Ocarina of Time'],
  ['mm', 'Majora’s Mask'],
  ['more', 'More tunes'],
];

/**
 * mood: the air around the ocarina while it's played (ocarinapage.js): stars, meadow, forest, sun, time, rain, fire,
 * water, shadow, sand, light, moon, wind. gel: its colour. bar: beats in a bar.
 */
const S = [
  // First steps
  { id: 'five', shelf: 'first', title: 'The five Zelda notes', tell: 'Every Zelda song uses only these.', mood: 'stars', gel: '#5cc8ff', bpm: 80, bar: 4, tune: 'a:2 d:2 r:2 l:2 u:4 u:2 l:2 r:2 d:2 a:4' },
  { id: 'scale', shelf: 'first', title: 'Up the ladder', tell: 'One finger at a time, from all closed.', mood: 'stars', gel: '#8c7bff', bpm: 80, bar: 4, tune: 'C5:1 D5:1 E5:1 F5:1 G5:1 A5:1 B5:1 C6:1 B5:1 A5:1 G5:1 F5:1 E5:1 D5:1 C5:2' },
  { id: 'twinkle', shelf: 'first', title: 'Twinkle, Twinkle, Little Star', tell: 'Low and easy.', mood: 'stars', gel: '#ffd76a', bpm: 96, bar: 4, tune: 'C5 C5 G5 G5 A5 A5 G5:2 F5 F5 E5 E5 D5 D5 C5:2 G5 G5 F5 F5 E5 E5 D5:2 G5 G5 F5 F5 E5 E5 D5:2 C5 C5 G5 G5 A5 A5 G5:2 F5 F5 E5 E5 D5 D5 C5:2' },
  // Ocarina of Time
  { id: 'lullaby', shelf: 'oot', title: 'Zelda’s Lullaby', tell: 'Three notes, twice. The place to start.', mood: 'stars', gel: '#b78cff', bpm: 108, bar: 3, tune: 'l:2 u:1 r:3 l:2 u:1 r:3' },
  { id: 'epona', shelf: 'oot', title: 'Epona’s Song', tell: 'Call the horse.', mood: 'meadow', gel: '#ff9a4d', bpm: 84, bar: 3, tune: 'u:.5 l:.5 r:2 u:.5 l:.5 r:2' },
  { id: 'saria', shelf: 'oot', title: 'Saria’s Song', tell: 'Quick and bouncy.', mood: 'forest', gel: '#5fd068', bpm: 126, bar: 4, tune: 'd:.5 r:.5 l:1 d:.5 r:.5 l:1' },
  { id: 'sun', shelf: 'oot', title: 'Sun’s Song', tell: 'Night to day and back.', mood: 'sun', gel: '#ffd23f', bpm: 100, bar: 3, tune: 'r:.5 d:.5 u:2 r:.5 d:.5 u:2' },
  { id: 'time', shelf: 'oot', title: 'Song of Time', tell: 'Slow. Let the low D ring.', mood: 'time', gel: '#5aa9ff', bpm: 92, bar: 4, tune: 'r:1 a:2 d:1 r:1 a:2 d:1' },
  { id: 'storms', shelf: 'oot', title: 'Song of Storms', tell: 'Bring an umbrella.', mood: 'rain', gel: '#7fa6c9', bpm: 104, bar: 3, tune: 'a:.5 d:.5 u:2 a:.5 d:.5 u:2' },
  { id: 'minuet', shelf: 'oot', title: 'Minuet of Forest', tell: 'A big jump first, then a sway.', mood: 'forest', gel: '#3fcf7f', bpm: 92, bar: 4, tune: 'a:.5 u:1.5 l:1 r:1 l:.5 r:2' },
  { id: 'bolero', shelf: 'oot', title: 'Bolero of Fire', tell: 'Eight notes, all steady.', mood: 'fire', gel: '#ff5a36', bpm: 96, bar: 4, tune: 'd:.5 a:.5 d:.5 a:.5 r:.5 d:.5 r:.5 d:2.5' },
  { id: 'serenade', shelf: 'oot', title: 'Serenade of Water', tell: 'Two of the same note: tongue each one.', mood: 'water', gel: '#33c8e0', bpm: 92, bar: 4, tune: 'a:1 d:1 r:1 r:1 l:4' },
  { id: 'nocturne', shelf: 'oot', title: 'Nocturne of Shadow', tell: 'Seven notes, a deep drop in the middle.', mood: 'shadow', gel: '#9a6bd8', bpm: 88, bar: 4, tune: 'l:1 r:.5 r:.5 a:1 l:.5 r:.5 d:2' },
  { id: 'requiem', shelf: 'oot', title: 'Requiem of Spirit', tell: 'Low and serious.', mood: 'sand', gel: '#e8a04a', bpm: 84, bar: 4, tune: 'a:1 d:.5 a:.5 r:1 d:1 a:2' },
  { id: 'prelude', shelf: 'oot', title: 'Prelude of Light', tell: 'High and bright.', mood: 'light', gel: '#fff0a8', bpm: 96, bar: 4, tune: 'u:.5 r:1.5 u:.5 r:.5 l:.5 u:2.5' },
  // Majora's Mask
  { id: 'healing', shelf: 'mm', title: 'Song of Healing', tell: 'Three notes down. Gently.', mood: 'moon', gel: '#c7a6ff', bpm: 88, bar: 4, tune: 'l:1 r:1 d:2 l:1 r:1 d:2' },
  { id: 'soaring', shelf: 'mm', title: 'Song of Soaring', tell: 'Three notes up.', mood: 'wind', gel: '#8fe0ff', bpm: 112, bar: 4, tune: 'd:.5 l:.5 u:1 d:.5 l:.5 u:1' },
  { id: 'sonata', shelf: 'mm', title: 'Sonata of Awakening', tell: 'High calls, low answers.', mood: 'forest', gel: '#7bd88a', bpm: 100, bar: 4, tune: 'u:1 l:1 u:.5 l:.5 a:1 r:1 a:3' },
  { id: 'goron', shelf: 'mm', title: 'Goron Lullaby', tell: 'Rock the baby to sleep.', mood: 'moon', gel: '#d8b07a', bpm: 92, bar: 4, tune: 'a:1 r:1 l:2 a:1 r:1 l:2 r:1 a:3' },
  { id: 'bossa', shelf: 'mm', title: 'New Wave Bossa Nova', tell: 'Loose shoulders.', mood: 'water', gel: '#4fd6c0', bpm: 108, bar: 4, tune: 'l:.5 u:.5 l:.5 r:.5 d:1 l:.5 r:2.5' },
  { id: 'elegy', shelf: 'mm', title: 'Elegy of Emptiness', tell: 'Lonely on purpose.', mood: 'sand', gel: '#b9a58c', bpm: 84, bar: 4, tune: 'r:1.5 l:.5 r:1 d:1 r:.5 u:.5 l:3' },
  { id: 'oath', shelf: 'mm', title: 'Oath to Order', tell: 'Down the stairs and up to the sky.', mood: 'light', gel: '#ffcf7a', bpm: 88, bar: 4, tune: 'r:1 d:1 a:1 d:1 r:1 u:3' },
  // Old tunes
  { id: 'ode', shelf: 'more', title: 'Ode to Joy', tell: 'Beethoven. Only five low notes.', mood: 'light', gel: '#ffb547', bpm: 108, bar: 4, tune: 'E5 E5 F5 G5 G5 F5 E5 D5 C5 C5 D5 E5 E5:1.5 D5:.5 D5:2 E5 E5 F5 G5 G5 F5 E5 D5 C5 C5 D5 E5 D5:1.5 C5:.5 C5:2' },
  { id: 'grace', shelf: 'more', title: 'Amazing Grace', tell: 'Long breaths.', mood: 'sun', gel: '#ffcf7a', bpm: 84, bar: 3, tune: 'C5:1 F5:2 A5:.5 F5:.5 A5:2 G5:1 F5:2 D5:1 C5:2 C5:1 F5:2 A5:.5 F5:.5 A5:2 G5:1 C6:5 A5:1 C6:2 A5:.5 F5:.5 A5:2 G5:1 F5:2 D5:1 C5:2 C5:1 F5:2 A5:.5 F5:.5 A5:2 G5:1 F5:5' },
  { id: 'fair', shelf: 'more', title: 'Scarborough Fair', tell: 'It could be from Hyrule.', mood: 'meadow', gel: '#8fd08a', bpm: 112, bar: 3, tune: 'D5:2 D5:1 A5:2 A5:1 E5:1.5 F5:.5 E5:1 D5:5 A5:1 C6:1 D6:2 C6:1 A5:1 B5:1 G5:1 A5:4 D6:1 D6:2 D6:1 C6:2 A5:1 A5:1 G5:1 F5:.5 E5:.5 C5:5 D5:1 A5:2 G5:1 F5:1 E5:1 D5:1 C5:3 D5:3' },
  { id: 'jingle', shelf: 'more', title: 'Jingle Bells', tell: 'Same note, over and over: good tonguing practice.', mood: 'moon', gel: '#ff6b6b', bpm: 116, bar: 4, tune: 'E5 E5 E5:2 E5 E5 E5:2 E5 G5 C5:1.5 D5:.5 E5:4 F5 F5 F5:1.5 F5:.5 F5 E5 E5 E5:.5 E5:.5 E5 D5 D5 E5 D5:2 G5:2 E5 E5 E5:2 E5 E5 E5:2 E5 G5 C5:1.5 D5:.5 E5:4 F5 F5 F5:1.5 F5:.5 F5 E5 E5 E5:.5 E5:.5 G5 G5 F5 D5 C5:4' },
  { id: 'greensleeves', shelf: 'more', title: 'Greensleeves', tell: 'Two sharps and the very top notes.', mood: 'forest', gel: '#4fbf7a', bpm: 104, bar: 3, tune: 'A5:1 C6:2 D6:1 E6:1.5 F6:.5 E6:1 D6:2 B5:1 G5:1.5 A5:.5 B5:1 C6:2 A5:1 A5:1.5 G#5:.5 A5:1 B5:2 G#5:1 E5:2 A5:1 C6:2 D6:1 E6:1.5 F6:.5 E6:1 D6:2 B5:1 G5:1.5 A5:.5 B5:1 C6:1.5 B5:.5 A5:1 G#5:1.5 F#5:.5 G#5:1 A5:2' },
];

const ready = (s) => ({ ...s, notes: readTune(s.tune), zelda: s.shelf === 'oot' || s.shelf === 'mm' });
export const SONGS = S.map(ready);

/** Every Ocarina of Time song in one go, a breath between each: the long one to be proud of. */
function medley() {
  const notes = [];
  const parts = [];
  let t = 0;
  for (const s of SONGS.filter((x) => x.shelf === 'oot')) {
    parts.push({ t, id: s.id, title: s.title });
    for (const x of s.notes) notes.push({ n: x.n, t: t + x.t, d: x.d });
    const last = s.notes[s.notes.length - 1];
    t += Math.ceil((last.t + last.d) / 4) * 4;
  }
  return { id: 'medley', shelf: 'oot', title: 'All twelve in a row', tell: 'The whole songbook, one breath between songs.', mood: 'time', gel: '#ffb547', bpm: 96, bar: 4, notes, parts, zelda: true };
}
SONGS.splice(SONGS.findIndex((s) => s.shelf === 'mm'), 0, medley());
export const songById = (id) => SONGS.find((s) => s.id === id) || null;

/**
 * What you play when it counts: a short song goes round twice (with a breath between), a long one once.
 * → [{ n, t, d }] in beats
 */
export function wholeSong(song) {
  if (song.notes.length > 10) return song.notes.map((x) => ({ ...x }));
  const last = song.notes[song.notes.length - 1];
  const len = Math.ceil((last.t + last.d) / song.bar) * song.bar;
  return [0, 1].flatMap((r) => song.notes.map((x) => ({ n: x.n, t: x.t + r * len, d: x.d })));
}

/** Played from memory, with no song picked: the Zelda song these last notes spell, or null. */
export function recognise(ns) {
  let best = null;
  for (const s of SONGS) {
    if (!s.zelda || s.parts || ns.length < s.notes.length) continue;
    const at = ns.length - s.notes.length;
    if (s.notes.every((x, i) => x.n === ns[at + i]) && (!best || s.notes.length > best.notes.length)) best = s;
  }
  return best;
}
