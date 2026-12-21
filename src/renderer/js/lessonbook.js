/**
 * 4.60: the path. Every unit a player goes through, and the lessons added to the first eighteen
 * (which are in lessons.js). Data only: a lesson's fields are explained above FIRST in lessons.js.
 *
 *   n(beat, string, fret, length, tech)   string 0 is the lowest; beats from the first bar
 *   ch(beat, shape, length, tech)         shapes: SHAPES in lessons.js
 *   tech: hammerOn pullOff palmMute mute tremolo slap pop accent tap harmonic slideTo bend release vibrato
 *         curve: [[beats in, half steps], …]   the bend drawn out ([0, 2] first: bent before you pick)
 *         shake: beats   hold it still that long, then vibrato · vib: 1 gentle, 2 normal, 3 wide
 *   goals: what the Coach's ear marks besides the notes (technique.js)
 */
export const n = (b, s, f, len, tech = {}) => ({ b, s, f, len, ...tech });
export const ch = (b, name, len, tech = {}) => ({ b, chord: name, len, ...tech });
export const eighths = (from, count, s, f, tech = {}) => Array.from({ length: count }, (_, i) => n(from + i * 0.5, s, f, 0.5, tech));
/** Notes in a row, evenly spaced: run(0, 0.5, [[string, fret, tech?], …]). */
export const run = (from, step, list) => list.map(([s, f, tech], i) => n(from + i * step, s, f, step, tech || {}));
const bars = (list, fn) => list.flatMap((x, i) => fn(i * 4, x, i));

export const UNITS = [
  { id: 'start', for: 'guitar', name: 'First steps', sub: 'Clean notes, in time', icon: 'guitar', hue: 200, order: ['open', 'sustain', 'riff', 'picking', 'spider', 'skipping'] },
  { id: 'rhythm', for: 'guitar', name: 'The rhythm hand', sub: 'Chords, strumming, the pocket', icon: 'music', hue: 48, order: ['power', 'chords', 'strum', 'offbeat', 'barre', 'funk'] },
  { id: 'smooth', for: 'guitar', name: 'Smooth hands', sub: 'More notes, fewer picks', icon: 'repeat', hue: 268, order: ['legato', 'slides', 'trills', 'legato3'] },
  { id: 'sing', for: 'guitar', name: 'Make it sing', sub: 'Bends and vibrato, in tune', icon: 'mic', hue: 8, order: ['halfbend', 'bends', 'steps', 'release', 'prebend', 'vibrato', 'late', 'bendshake', 'widevib'] },
  { id: 'lead', for: 'guitar', name: 'Taking a solo', sub: 'The scale, and how to speak with it', icon: 'star', hue: 32, order: ['box', 'threes', 'shift', 'rake', 'blueslick'] },
  { id: 'heavy', for: 'guitar', name: 'Fast and heavy', sub: 'Mutes, gallops, sweeps, taps', icon: 'amp', hue: 345, order: ['palm', 'gallop', 'heavyriff', 'tremolo', 'harmonics', 'tap', 'sweep'] },
  { id: 'b-start', for: 'bass', name: 'First steps', sub: 'You and the kick drum', icon: 'guitar', hue: 200, order: ['bass-roots', 'bass-sustain', 'bass-eighths'] },
  { id: 'b-groove', for: 'bass', name: 'In the pocket', sub: 'Octaves, gaps and ghosts', icon: 'drum', hue: 48, order: ['bass-octaves', 'bass-offbeat', 'bass-ghost', 'bass-gallop'] },
  { id: 'b-lines', for: 'bass', name: 'Making lines', sub: 'From one chord to the next', icon: 'compass', hue: 140, order: ['bass-walk', 'bass-lead-in', 'bass-fills', 'bass-walking'] },
  { id: 'b-colour', for: 'bass', name: 'Colour', sub: 'Slides, hammers, mutes, bells', icon: 'sparkle', hue: 268, order: ['bass-slides', 'bass-legato', 'bass-palm', 'bass-vibrato', 'bass-harmonics'] },
  { id: 'b-slap', for: 'bass', name: 'Slap', sub: 'Thumb and pop', icon: 'hand', hue: 8, order: ['bass-slap', 'bass-slap2'] },
];

const PENTA = [[0, 5], [0, 8], [1, 5], [1, 7], [2, 5], [2, 7], [3, 5], [3, 7], [4, 5], [4, 8], [5, 5], [5, 8]]; // A minor pentatonic, first box

export const MORE = [
  // ------------------------------------------------------- first steps --
  {
    id: 'open', unit: 'start', goals: ['timing'], technique: 'single', for: 'guitar', title: 'Four strings, four beats', icon: 'guitar', bpm: 90, roots: ['E', 'A', 'D', 'G'],
    says: ['One note a beat. You and the drums, nothing else.', 'nod'],
    how: [['Down-strokes', 'Every note is a down-stroke, right on the click.'], ['Listen to the snare', 'It lands on 2 and 4. Your note and the drum should sound like one thing.'], ['Then move over', 'After four, go to the next string without looking down.']],
    cue: 'One note on every beat',
    part: bars([0, 1, 2, 3], (b, s) => [0, 1, 2, 3].map((i) => n(b + i, s, 0, 1))), end: n(16, 0, 0, 4),
  },
  {
    id: 'riff', unit: 'start', goals: ['timing'], technique: 'single', for: 'guitar', title: 'Your first riff', icon: 'music', bpm: 104, roots: ['E', 'E', 'A', 'E'],
    says: ['Five notes. That’s all a riff ever needed.', 'headbang'],
    how: [['First and third finger', 'Third finger on fret 3, slide the hand up for fret 5.'], ['Long, long, short short, long', 'Say it out loud first, then play it.'], ['Same again', 'The third bar is the same riff, one string over.']],
    cue: 'Long, long, short short, long',
    part: bars([0, 0, 1, 0], (b, s) => [n(b, s, 0, 1), n(b + 1, s, 3, 1), n(b + 2, s, 5, 0.5), n(b + 2.5, s, 3, 0.5), n(b + 3, s, 0, 1)]), end: n(16, 0, 0, 4),
  },
  {
    id: 'spider', unit: 'start', goals: ['timing'], technique: 'single', for: 'guitar', title: 'One finger per fret', icon: 'hand', bpm: 92, roots: ['A', 'A'],
    says: ['Four fingers, four frets. The oldest exercise there is.', 'conduct'],
    how: [['Each finger has a fret', 'First on 5, second on 6, third on 7, pinky on 8.'], ['Leave them down', 'On the way up, keep each finger pressed until you change string.'], ['Stay close', 'Fingers hover just above the strings. No flying pinky.']],
    cue: '1, 2, 3, 4 on every string, then back down',
    part: [...run(0, 0.5, [0, 1, 2, 3].flatMap((s) => [5, 6, 7, 8].map((f) => [s, f]))), ...run(8, 0.5, [3, 2, 1, 0].flatMap((s) => [8, 7, 6, 5].map((f) => [s, f])))], end: n(16, 0, 5, 4),
  },
  {
    id: 'skipping', unit: 'start', goals: ['timing'], technique: 'single', for: 'guitar', title: 'Skipping strings', icon: 'fit', bpm: 88, roots: ['A', 'A'],
    says: ['Jump a string and don’t clip the one in the middle.', 'point'],
    how: [['Down, up', 'The low note is a down-stroke, the high one an up-stroke, every time.'], ['Aim with the wrist', 'Your hand hops; the pick doesn’t dig in deeper.'], ['Slow is the trick', 'Hit every string clean before you go faster.']],
    cue: 'Low, high, low, high: skip the string between',
    part: run(0, 0.5, [[0, 5], [2, 7], [1, 5], [3, 7], [2, 5], [4, 8], [3, 5], [5, 8], [5, 5], [3, 7], [4, 5], [2, 7], [3, 5], [1, 7], [2, 5], [0, 8]]), end: n(8, 0, 5, 4),
  },
  // -------------------------------------------------------- rhythm hand --
  {
    id: 'strum', unit: 'rhythm', goals: ['timing'], technique: 'chord', for: 'guitar', title: 'Strumming with a chk', icon: 'hand', bpm: 92, roots: ['G', 'C', 'E', 'D'],
    says: ['The hand never stops. Even when it hits nothing.', 'conduct'],
    how: [['Keep swinging', 'Your arm goes down on every beat and up in between, whether you hit the strings or not.'], ['The chk', 'On 2 and 4, lift the fretting fingers a little: the strum goes chk.'], ['Then it rings', 'Press again and catch the up-stroke right after.']],
    cue: 'Ring, chk, ring ring ring, chk',
    part: bars(['G', 'C', 'Em', 'D'], (b, c) => [ch(b, c, 1), ch(b + 1, c, 0.5, { mute: true }), ch(b + 1.5, c, 0.5), ch(b + 2, c, 0.5), ch(b + 2.5, c, 0.5), ch(b + 3, c, 1, { mute: true })]), end: ch(16, 'G', 4),
  },
  {
    id: 'offbeat', unit: 'rhythm', goals: ['timing'], technique: 'chord', for: 'guitar', title: 'The off-beat', icon: 'clock', bpm: 84, roots: ['A', 'D', 'E', 'A'],
    says: ['The drummer gets the beat. You get everything in between.', 'headbang'],
    how: [['Count it', 'One AND two AND: you only play the ANDs.'], ['Short', 'Squeeze the chord, then let go right away so it stops.'], ['Up-strokes', 'Three thin strings, a quick up-stroke each time.']],
    cue: 'Play the ANDs: between the beats',
    part: bars(['A top', 'D top', 'E top', 'A top'], (b, c) => [0.5, 1.5, 2.5, 3.5].map((i) => ch(b + i, c, 0.5))), end: ch(16, 'A top', 4),
  },
  {
    id: 'barre', unit: 'rhythm', goals: ['sustain'], technique: 'chord', for: 'guitar', title: 'Barre chords', icon: 'neck', bpm: 76, roots: ['G', 'A', 'C', 'D'],
    says: ['One finger across all of it. Yes, it hurts. No, not forever.', 'shrug'],
    how: [['Roll the finger', 'Lay your first finger a little on its side, right against the fret.'], ['Pull with the arm', 'Let your arm’s weight pull back; don’t squeeze with the thumb.'], ['One shape, any chord', 'The same shape moves up the neck: fret 3 is G, fret 5 is A.']],
    cue: 'Two strums each, and let them ring',
    part: bars(['G barre', 'Am barre', 'C barre', 'D barre'], (b, c) => [ch(b, c, 2), ch(b + 2, c, 2)]), end: ch(16, 'G barre', 4),
  },
  {
    id: 'funk', unit: 'rhythm', goals: ['timing'], technique: 'chord', for: 'guitar', title: 'Sixteenths', icon: 'drum', bpm: 88, roots: ['E', 'E', 'D', 'E'], feel: 'funk',
    says: ['Your arm is a machine. The left hand decides what’s heard.', 'headbang'],
    how: [['Four to a beat', 'Down, up, down, up on every beat, small and loose.'], ['Mostly mutes', 'Rest the fretting hand on the strings; only press for the notes that ring.'], ['Feel the three', 'The ringing chords come every third stroke: that’s the funk.']],
    cue: 'Ring, chk chk, ring, chk chk, ring, chk',
    part: bars(['E9', 'E9', 'D9', 'E9'], (b, c) => [0, 2].flatMap((h) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ch(b + h + i * 0.25, c, 0.25, i % 3 === 0 ? {} : { mute: true })))), end: ch(16, 'E9', 4),
  },
  // ------------------------------------------------------- smooth hands --
  {
    id: 'trills', unit: 'smooth', goals: ['legato'], technique: 'legato', for: 'guitar', title: 'Trills', icon: 'wave', bpm: 72, roots: ['A', 'D', 'A', 'A'],
    says: ['One pick. The fingers do the rest.', 'conduct'],
    how: [['Pick once', 'Only the first note of each group is picked.'], ['Hammer, pull, hammer', 'Keep the first finger pressed the whole time.'], ['Snap it', 'Pull off slightly towards the floor so the string is flicked, not just let go.']],
    cue: 'Pick one, hammer, pull, hammer, then let it ring',
    part: bars([[3, 5, 7], [4, 5, 8], [2, 5, 7], [3, 5, 7]], (b, [s, lo, hi]) => [0, 2].flatMap((h) => [n(b + h, s, lo, 0.25), n(b + h + 0.25, s, hi, 0.25, { hammerOn: true }), n(b + h + 0.5, s, lo, 0.25, { pullOff: true }), n(b + h + 0.75, s, hi, 1.25, { hammerOn: true })])), end: n(16, 3, 5, 4),
  },
  {
    id: 'legato3', unit: 'smooth', goals: ['legato'], technique: 'legato', for: 'guitar', title: 'Three on a string', icon: 'levels', bpm: 66, roots: ['A', 'A'],
    says: ['Six picks, eighteen notes. That’s how they do it.', 'fistpump'],
    how: [['First, second or third, pinky', 'Three notes on every string, one pick each.'], ['Even triplets', 'Say tri-po-let on each beat.'], ['Push down', 'Hammer from the knuckle. The last note should be as loud as the first.']],
    cue: 'One pick per string, three notes each',
    part: [...[[0, 5, 7, 8], [1, 5, 7, 8], [2, 5, 7, 9], [3, 5, 7, 9], [4, 6, 8, 10], [5, 7, 8, 10]].flatMap(([s, a, b, c], i) => [n(i, s, a, 1 / 3), n(i + 1 / 3, s, b, 1 / 3, { hammerOn: true }), n(i + 2 / 3, s, c, i === 5 ? 1 : 1 / 3, { hammerOn: true })])], end: n(8, 4, 10, 4),
  },
  // ------------------------------------------------------- make it sing --
  {
    id: 'halfbend', unit: 'sing', goals: ['bend'], technique: 'bend', for: 'guitar', title: 'Half bends', icon: 'sparkle', bpm: 72, roots: ['A', 'A', 'A', 'D'],
    says: ['Play the note you want. Now bend up and find it again.', 'sing'],
    how: [['Hear it first', 'The first note of each pair is where the bend has to land.'], ['One fret’s worth', 'A half bend is a small push. Less than you think.'], ['Watch the white mark', 'It’s your own pitch. Stop when it meets the gold bar.']],
    cue: 'Play the target, then bend up to it',
    part: [n(0, 3, 8, 2), n(2, 3, 7, 2, { bend: 1 }), n(4, 4, 8, 2), n(6, 4, 7, 2, { bend: 1 }), n(8, 3, 8, 2), n(10, 3, 7, 2, { bend: 1 }), n(12, 2, 8, 2), n(14, 2, 7, 2, { bend: 1 })], end: n(16, 3, 7, 4),
  },
  {
    id: 'steps', unit: 'sing', goals: ['bend'], technique: 'bend', for: 'guitar', title: 'Half, full, one and a half', icon: 'levels', bpm: 66, roots: ['A', 'A', 'D', 'A'],
    says: ['Same fret, three different notes. Your ears do this one.', 'point'],
    how: [['Same place, further each time', 'One fret, two frets, three frets up.'], ['Get your hand under it', 'For the big one, hook your thumb over the neck and turn the whole wrist.'], ['Don’t guess', 'Watch where the gold bar is before you pick.']],
    cue: 'A little higher each time',
    part: [n(0, 3, 7, 2, { bend: 1 }), n(2, 3, 7, 2, { bend: 2 }), n(4, 3, 7, 4, { bend: 3 }), n(8, 4, 8, 2, { bend: 1 }), n(10, 4, 8, 2, { bend: 2 }), n(12, 4, 8, 4, { bend: 3 })], end: n(16, 3, 7, 4),
  },
  {
    id: 'release', unit: 'sing', goals: ['bend'], technique: 'bend', for: 'guitar', title: 'Up, hold, and let down', icon: 'chart', bpm: 72, roots: ['A', 'D', 'A', 'A'],
    says: ['Getting up is easy. Coming down nicely, that’s class.', 'bow'],
    how: [['One pick', 'Pick once; the string rings through all of it.'], ['Hold the top', 'Keep it on the gold bar while the ribbon is flat.'], ['Come down slowly', 'Follow the ribbon back down without letting go of the string.']],
    cue: 'Up, hold it there, then let it down with the ribbon',
    part: [n(0, 3, 7, 4, { curve: [[0.6, 2], [2, 2], [3, 0]] }), n(4, 4, 8, 4, { curve: [[0.6, 2], [2, 2], [3, 0]] }), n(8, 3, 7, 2, { curve: [[0.4, 2], [0.9, 2], [1.5, 0]] }), n(10, 3, 5, 2), n(12, 3, 7, 4, { curve: [[0.5, 2], [2.4, 2], [3.4, 0]] })], end: n(16, 2, 7, 4),
  },
  {
    id: 'prebend', unit: 'sing', goals: ['bend'], technique: 'bend', for: 'guitar', title: 'Bent before you pick', icon: 'eye', bpm: 66, roots: ['A', 'A', 'D', 'A'],
    says: ['Push it up in silence. Then pick, and let it cry down.', 'sing'],
    how: [['Bend first, quietly', 'Push the string up before the note arrives, without a sound.'], ['Know the distance', 'You can’t hear it yet: your fingers have to remember how far a full bend is.'], ['Pick, then release', 'Pick at the top and follow the ribbon down.']],
    cue: 'Already bent when you pick, then let it down',
    part: [n(0, 3, 7, 3, { curve: [[0, 2], [1, 2], [2.2, 0]] }), n(4, 4, 8, 3, { curve: [[0, 2], [1, 2], [2.2, 0]] }), n(8, 3, 7, 3, { curve: [[0, 2], [1.4, 2], [2.4, 0]] }), n(12, 4, 8, 3, { curve: [[0, 2], [1.4, 2], [2.4, 0]] })], end: n(16, 3, 5, 4),
  },
  {
    id: 'late', unit: 'sing', goals: ['vibrato'], technique: 'sustain', skill: 'vibrato', for: 'guitar', title: 'Hold it, then shake it', icon: 'wave', bpm: 72, roots: ['A', 'G', 'A', 'A'],
    says: ['Let the note speak first. Then give it some feeling.', 'sing'],
    how: [['Still at first', 'Hold the note perfectly straight for a beat and a half.'], ['One push per bulge', 'When the bulges on the ribbon arrive, push once for each.'], ['Keep going to the end', 'Don’t let the shake die before the note does.']],
    cue: 'Straight first, then one push for every bulge',
    part: [n(0, 4, 5, 4, { shake: 1.5 }), n(4, 3, 7, 4, { shake: 1.5 }), n(8, 4, 8, 4, { shake: 1.5 }), n(12, 3, 5, 4, { shake: 1.5 })], end: n(16, 4, 5, 4, { vibrato: true }),
  },
  {
    id: 'bendshake', unit: 'sing', goals: ['bend', 'vibrato'], technique: 'bend', skill: 'vibrato', for: 'guitar', title: 'Bend it and shake it', icon: 'star', bpm: 66, roots: ['A', 'A', 'D', 'A'],
    says: ['The hardest pretty thing on a guitar. Take your time.', 'conduct'],
    how: [['Get up there first', 'Bend to the gold bar and hold it still.'], ['Shake downwards', 'From the top, let it down a hair and push back up, again and again.'], ['Three fingers', 'Ring finger on the note, two behind it. One finger can’t do this for long.']],
    cue: 'Bend, hold it still, then shake from the top',
    part: [n(0, 3, 7, 4, { curve: [[0.6, 2]], shake: 1.6 }), n(4, 4, 8, 4, { curve: [[0.6, 2]], shake: 1.6 }), n(8, 4, 10, 4, { curve: [[0.6, 2]], shake: 1.6 }), n(12, 3, 7, 4, { curve: [[0.6, 2]], shake: 1.6 })], end: n(16, 4, 5, 4, { vibrato: true }),
  },
  {
    id: 'widevib', unit: 'sing', goals: ['vibrato'], technique: 'sustain', skill: 'vibrato', for: 'guitar', title: 'Wide rock vibrato', icon: 'amp', bpm: 66, roots: ['A', 'C', 'G', 'A'],
    says: ['Not a tremble. A statement.', 'fistpump'],
    how: [['Bigger, a bit slower', 'Wide bulges on the ribbon: push almost a whole fret’s worth each time.'], ['Turn the wrist', 'Your hand rocks like you’re turning a key; the finger just hangs on.'], ['Come home', 'Let it back to the straight note between pushes, or it sounds sharp.']],
    cue: 'Big, slow, even pushes',
    part: [n(0, 3, 9, 4, { vibrato: true, vib: 3 }), n(4, 3, 5, 4, { vibrato: true, vib: 3 }), n(8, 4, 8, 4, { vibrato: true, vib: 3 }), n(12, 4, 5, 4, { vibrato: true, vib: 3 })], end: n(16, 3, 7, 4, { vibrato: true, vib: 3 }),
  },
  // ------------------------------------------------------ taking a solo --
  {
    id: 'box', unit: 'lead', goals: ['timing'], technique: 'single', for: 'guitar', title: 'The box', icon: 'grid', bpm: 96, roots: ['A', 'A', 'A', 'A'],
    says: ['Five notes. Every solo you love is hiding in here.', 'point'],
    how: [['Two notes a string', 'First finger on fret 5, always. Ring finger or pinky for the other.'], ['Up, then down', 'Alternate picking all the way. No stopping at the top.'], ['It moves', 'The same shape at fret 5 is A minor, at fret 7 it’s B minor.']],
    cue: 'Up the box and back down',
    part: [...run(0, 0.5, PENTA), n(6, 5, 8, 2), ...run(8, 0.5, [...PENTA].reverse()), n(14, 0, 5, 2)], end: n(16, 1, 7, 4),
  },
  {
    id: 'threes', unit: 'lead', goals: ['timing'], technique: 'single', for: 'guitar', title: 'The box in threes', icon: 'levels', bpm: 72, roots: ['A', 'A'], feel: 'shuffle',
    says: ['Three up, one back, three up. Sounds twice as clever.', 'conduct'],
    how: [['Groups of three', 'Play three notes of the scale, go back to the second one, play three more.'], ['One group per beat', 'The first of each three lands on the beat: lean on it.'], ['Look ahead', 'Watch the next group, not the one you’re playing.']],
    cue: 'Three notes a beat, one step further each time',
    part: Array.from({ length: 8 }, (_, i) => [0, 1, 2].map((k) => n(i + k / 3, ...PENTA[i + k + 1], 1 / 3))).flat(), end: n(8, 4, 8, 4, { vibrato: true }),
  },
  {
    id: 'shift', unit: 'lead', goals: ['sustain'], technique: 'slide', for: 'guitar', title: 'Out of the box', icon: 'compass', bpm: 84, roots: ['A', 'D', 'A', 'E'],
    says: ['Slide out of the box. There’s a whole neck up there.', 'beckon'],
    how: [['The slide is the bridge', 'Slide from fret 7 to 9 and your hand is in a new place.'], ['Take the hand with you', 'Move the whole hand, not just the finger.'], ['And back', 'Slide back down the same way to come home.']],
    cue: 'Slide to change position, take the hand with you',
    part: [0, 8].flatMap((b) => [n(b, 2, 5, 0.5), n(b + 0.5, 2, 7, 1.5, { slideTo: 9 }), n(b + 2, 3, 7, 0.5), n(b + 2.5, 3, 9, 0.5), n(b + 3, 4, 8, 1), n(b + 4, 4, 10, 1), n(b + 5, 4, 8, 0.5), n(b + 5.5, 3, 9, 1.5, { slideTo: 7 }), n(b + 7, 3, 5, 1)]), end: n(16, 2, 7, 4, { vibrato: true }),
  },
  {
    id: 'rake', unit: 'lead', goals: [], technique: 'single', for: 'guitar', title: 'Rakes', icon: 'fit', bpm: 76, roots: ['A', 'A', 'D', 'A'],
    says: ['Drag the pick across the dead ones, then boom, the note.', 'fistpump'],
    how: [['One long down-stroke', 'The pick falls through two muted strings and lands on the note. One move, not three.'], ['Dead strings', 'Lay your first finger flat across them, and rest your picking hand on them too.'], ['The note wins', 'The rake is only the run-up. Dig in on the last string.']],
    cue: 'One stroke: scratch, scratch, note',
    part: [[4, 8], [5, 8], [4, 5], [3, 7]].flatMap(([s, f], i) => [n(i * 4, s - 1, 5, 1), n(i * 4 + 1.84, s - 2, 5, 0.08, { mute: true }), n(i * 4 + 1.92, s - 1, 5, 0.08, { mute: true }), n(i * 4 + 2, s, f, 2, { vibrato: i === 3, accent: true })]), end: n(16, 4, 8, 4, { bend: 2 }),
  },
  {
    id: 'blueslick', unit: 'lead', goals: ['bend', 'vibrato'], technique: 'bend', for: 'guitar', title: 'A blues lick', icon: 'mic', bpm: 80, roots: ['A', 'A', 'D', 'A'], feel: 'shuffle',
    says: ['Everything you’ve learned, in four bars. Make it hurt a little.', 'sing'],
    how: [['Call and answer', 'The first two bars ask, the last two answer. Leave the gap.'], ['Long, short', 'It swings: the first of each pair is twice as long.'], ['Finish it', 'The last note gets all your vibrato.']],
    cue: 'Bend, answer, bend, and shake the last one',
    part: [n(0, 3, 7, 1, { bend: 2 }), n(1, 4, 5, 2 / 3), n(5 / 3, 5, 5, 1 / 3), n(2, 4, 8, 2 / 3), n(8 / 3, 4, 5, 1 / 3), n(3, 3, 7, 1), n(4, 3, 5, 2 / 3), n(14 / 3, 2, 7, 1 / 3), n(5, 2, 7, 3, { vibrato: true }),
      n(8, 4, 8, 2, { bend: 2 }), n(10, 4, 5, 2 / 3), n(32 / 3, 3, 7, 1 / 3), n(11, 3, 5, 1), n(12, 2, 7, 4, { shake: 1 })], end: n(16, 2, 7, 4, { vibrato: true }),
  },
  // ----------------------------------------------------- fast and heavy --
  {
    id: 'gallop', unit: 'heavy', goals: ['mute'], technique: 'single', for: 'guitar', title: 'The gallop', icon: 'repeat', bpm: 104, roots: ['E', 'E', 'G', 'A'], feel: 'metal',
    says: ['Dugga-dugga-dugga. The horses are coming.', 'headbang'],
    how: [['Down, down-up', 'One long, two short: down, then down-up.'], ['Palm on', 'Your hand stays on the bridge the whole time.'], ['Accent the first', 'Dig in on the beat, let the two short ones follow.']],
    cue: 'Long, short short, long, short short',
    part: bars([[0, 0], [0, 0], [0, 3], [0, 5]], (b, [s, f]) => [0, 1, 2, 3].flatMap((i) => [n(b + i, s, f, 0.5, { palmMute: true }), n(b + i + 0.5, s, f, 0.25, { palmMute: true }), n(b + i + 0.75, s, f, 0.25, { palmMute: true })])), end: ch(16, 'E5', 4),
  },
  {
    id: 'heavyriff', unit: 'heavy', goals: ['mute'], technique: 'chord', for: 'guitar', title: 'Chug and stab', icon: 'amp', bpm: 112, roots: ['E', 'E', 'E', 'E'], feel: 'metal',
    says: ['The silence is as heavy as the noise.', 'headbang'],
    how: [['Chugs tight', 'Palm down for the low notes: short and dry.'], ['Stabs open', 'Lift the palm the moment a chord comes, and put it straight back.'], ['Stop dead', 'Squeeze off each stab so there’s a hole after it.']],
    cue: 'Chug chug STAB, chug chug STAB STAB',
    part: bars([['G5', 'A5'], ['G5', 'F5'], ['G5', 'A5'], ['Bb5', 'A5']], (b, [x, y]) => [...eighths(b, 2, 0, 0, { palmMute: true }), ch(b + 1, x, 0.5, { accent: true }), ...eighths(b + 1.5, 2, 0, 0, { palmMute: true }), ch(b + 2.5, x, 0.5, { accent: true }), ch(b + 3, y, 1, { accent: true })]), end: ch(16, 'E5', 4),
  },
  {
    id: 'harmonics', unit: 'heavy', goals: ['sustain'], technique: 'sustain', for: 'guitar', title: 'Bells', icon: 'sparkle', bpm: 76, roots: ['E', 'E', 'A', 'E'],
    says: ['Don’t press. Just touch. Then listen.', 'whisper'],
    how: [['Right over the fret', 'Touch the string exactly above the metal of fret 12, 7 or 5. Don’t press it down.'], ['Pick, then let go', 'Lift the finger just after picking, and it rings like a bell.'], ['Near the bridge', 'Pick closer to the bridge for a brighter bell.']],
    cue: 'Touch the string right above the fret, don’t press',
    part: [n(0, 5, 12, 2, { harmonic: true }), n(2, 4, 12, 2, { harmonic: true }), n(4, 3, 12, 2, { harmonic: true }), n(6, 2, 12, 2, { harmonic: true }), n(8, 4, 7, 2, { harmonic: true }), n(10, 3, 7, 2, { harmonic: true }), n(12, 5, 5, 2, { harmonic: true }), n(14, 4, 5, 2, { harmonic: true })], end: n(16, 0, 12, 4, { harmonic: true }),
  },
  {
    id: 'tap', unit: 'heavy', goals: [], technique: 'legato', for: 'guitar', title: 'Tapping', icon: 'hand', bpm: 76, roots: ['A', 'F'], feel: 'rock',
    says: ['Both hands on the neck. Now you’re showing off.', 'bow'],
    how: [['Tap', 'Bring a picking-hand finger down hard on fret 12, right behind the metal.'], ['Pull off to the first', 'Flick it off sideways so fret 5 sounds.'], ['Hammer the third', 'Then hammer fret 8 with your pinky. Round and round.']],
    cue: 'Tap, pull off, hammer: three to a beat',
    part: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => { const s = 4; const hi = i < 4 ? 12 : 13; return [n(i, s, hi, 1 / 3, { tap: true }), n(i + 1 / 3, s, 5, 1 / 3, { pullOff: true }), n(i + 2 / 3, s, 8, 1 / 3, { hammerOn: true })]; }), end: n(8, 4, 10, 4, { vibrato: true }),
  },
  {
    id: 'sweep', unit: 'heavy', goals: [], technique: 'single', for: 'guitar', title: 'Sweep picking', icon: 'chart', bpm: 92, roots: ['A', 'E'],
    says: ['Don’t pick five strings. Fall through them.', 'conduct'],
    how: [['One long stroke', 'Push the pick down through all five strings in one smooth move, then pull it back up.'], ['One note at a time', 'Lift each finger as the next string sounds, or it turns into a chord.'], ['Slow and even', 'It has to be perfectly even slow before it’s any good fast.']],
    cue: 'One smooth stroke down, one smooth stroke back',
    part: [[[1, 12], [2, 10], [3, 9], [4, 10], [5, 8], 12], [[1, 7], [2, 5], [3, 4], [4, 5], [5, 3], 7]].flatMap((c, bar) => {
      const top = c[5];
      const five = c.slice(0, 5);
      return [...run(bar * 4, 0.2, five), n(bar * 4 + 1, 5, top, 1, { hammerOn: true }), ...run(bar * 4 + 2, 0.2, [...five].reverse()).map((x, i) => (i === 4 ? { ...x, len: 1.2 } : x))];
    }), end: n(8, 1, 12, 4),
  },
  // --------------------------------------------------------------- bass --
  {
    id: 'bass-eighths', unit: 'b-start', goals: ['timing'], technique: 'single', for: 'bass', title: 'Driving eighths', icon: 'repeat', bpm: 108, roots: ['A', 'F', 'C', 'G'],
    says: ['You’re the engine. Don’t rush the engine.', 'headbang'],
    how: [['Two to a beat', 'One on the beat, one exactly halfway.'], ['Same loudness', 'Every note as strong as the last: no weak second finger.'], ['Lean on the hi-hat', 'It plays eighths too. Hide your notes inside it.']],
    cue: 'Two notes a beat, all the same',
    part: bars([[1, 0], [0, 1], [1, 3], [0, 3]], (b, [s, f]) => eighths(b, 8, s, f)), end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-offbeat', unit: 'b-groove', goals: ['timing'], technique: 'single', for: 'bass', title: 'Leaving gaps', icon: 'clock', bpm: 96, roots: ['A', 'F', 'C', 'G'], feel: 'funk',
    says: ['What you don’t play is half the groove.', 'nod'],
    how: [['One is yours', 'The first beat is big and on time. Always.'], ['Then in between', 'The rest fall on the ANDs, between the beats.'], ['Stop the note', 'Lift your finger so the gaps are really silent.']],
    cue: 'ONE … and … and … and',
    part: bars([[1, 0], [0, 1], [1, 3], [0, 3]], (b, [s, f]) => [n(b, s, f, 1), n(b + 1.5, s, f, 0.5), n(b + 2.5, s + 2, f + 2, 0.5), n(b + 3.5, s, f, 0.5)]), end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-ghost', unit: 'b-groove', goals: ['timing'], technique: 'single', for: 'bass', title: 'Ghost notes', icon: 'eye', bpm: 84, roots: ['A', 'A', 'D', 'A'], feel: 'funk',
    says: ['Notes that are barely there. That’s the secret sauce.', 'whisper'],
    how: [['Touch, don’t press', 'Rest your fretting fingers on the string and pluck: a thud, no pitch.'], ['Lighter', 'Ghosts are quieter than the real notes.'], ['Keep the hand going', 'Steady sixteenths in your plucking hand, some real, some ghosts.']],
    cue: 'Note, ghost ghost, note, octave',
    part: bars([[1, 0], [1, 0], [1, 5], [1, 0]], (b, [s, f]) => [0, 2].flatMap((h) => [n(b + h, s, f, 0.5), n(b + h + 0.5, s, f, 0.25, { mute: true }), n(b + h + 0.75, s, f, 0.25, { mute: true }), n(b + h + 1, s, f, 0.5), n(b + h + 1.5, s + 2, f + 2, 0.5)])), end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-gallop', unit: 'b-groove', goals: ['timing'], technique: 'single', for: 'bass', title: 'The gallop', icon: 'drum', bpm: 100, roots: ['E', 'G', 'A', 'E'], feel: 'metal',
    says: ['Three fingers, one horse.', 'headbang'],
    how: [['Long, short short', 'One eighth, then two sixteenths, every beat.'], ['Alternate', 'First, second, first: keep the fingers taking turns.'], ['Stay relaxed', 'If your forearm burns, play softer, not slower.']],
    cue: 'Long, short short, long, short short',
    part: bars([[0, 0], [0, 3], [0, 5], [0, 0]], (b, [s, f]) => [0, 1, 2, 3].flatMap((i) => [n(b + i, s, f, 0.5), n(b + i + 0.5, s, f, 0.25), n(b + i + 0.75, s, f, 0.25)])), end: n(16, 0, 0, 4),
  },
  {
    id: 'bass-lead-in', unit: 'b-lines', goals: [], technique: 'single', for: 'bass', title: 'Leading into the next chord', icon: 'next', bpm: 96, roots: ['A', 'F', 'C', 'G'],
    says: ['Tell the band where you’re going, one beat early.', 'point'],
    how: [['The last beat is a sign', 'On beat 4, play the fret right next to where you’re going.'], ['Then land', 'Arrive on the new root exactly on ONE.'], ['It works everywhere', 'Any chord, any song: one fret below the next root.']],
    cue: 'Root, root, fifth, then one fret away from home',
    part: bars([[[1, 0], [2, 2], [0, 0]], [[0, 1], [1, 3], [1, 2]], [[1, 3], [2, 5], [0, 2]], [[0, 3], [1, 5], [0, 4]]], (b, [r, f, a]) => [n(b, ...r, 1), n(b + 1, ...r, 1), n(b + 2, ...f, 1), n(b + 3, ...a, 1)]), end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-fills', unit: 'b-lines', goals: ['timing'], technique: 'single', for: 'bass', title: 'Fills', icon: 'star', bpm: 92, roots: ['A', 'A', 'D', 'A'],
    says: ['Three bars for the band. One bar for you.', 'bow'],
    how: [['Hold the line', 'Steady roots until the fill.'], ['Same box', 'The fill is the pentatonic: two notes a string.'], ['Land it', 'However it goes, be back on the root on ONE.']],
    cue: 'Steady, steady, steady, FILL',
    part: [...eighths(0, 8, 1, 0), ...eighths(4, 8, 1, 0), ...eighths(8, 8, 1, 5), ...run(12, 0.5, [[3, 5], [3, 7], [3, 5], [2, 7], [2, 5], [1, 7], [1, 5], [0, 8]])], end: n(16, 0, 5, 4),
  },
  {
    id: 'bass-walking', unit: 'b-lines', goals: ['timing'], technique: 'single', for: 'bass', title: 'Walking the blues', icon: 'compass', bpm: 116, roots: ['A', 'D', 'A', 'E'], feel: 'shuffle',
    says: ['One foot in front of the other. Never stop walking.', 'nod'],
    how: [['A note a beat', 'Four notes a bar, long and even, each one touching the next.'], ['Climb the chord', 'Root, third, fifth, sixth, and on to the next root.'], ['Swing', 'Feel the long-short of the hi-hat, but keep your own notes straight on the beat.']],
    cue: 'Four even steps a bar',
    part: run(0, 1, [[1, 0], [1, 4], [2, 2], [2, 4], [1, 5], [2, 4], [2, 7], [3, 4], [2, 7], [2, 4], [2, 2], [1, 4], [1, 7], [1, 5], [1, 2], [0, 4]]), end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-vibrato', unit: 'b-colour', goals: ['vibrato'], technique: 'sustain', skill: 'vibrato', for: 'bass', title: 'Vibrato', icon: 'wave', bpm: 72, roots: ['A', 'D', 'A', 'E'],
    says: ['Yes, on a bass. Slow and wide.', 'sing'],
    how: [['Bigger strings, bigger push', 'Push and release from the wrist; the strings fight back.'], ['One push per bulge', 'Follow the bulges on the ribbon.'], ['Let it start still', 'Hold the note straight first, then shake it.']],
    cue: 'Straight first, then one push for every bulge',
    part: [n(0, 2, 7, 4, { shake: 1.5 }), n(4, 3, 7, 4, { shake: 1.5 }), n(8, 2, 7, 4, { shake: 1 }), n(12, 2, 5, 4, { shake: 1 })], end: n(16, 2, 7, 4, { vibrato: true }),
  },
  {
    id: 'bass-harmonics', unit: 'b-colour', goals: ['sustain'], technique: 'sustain', for: 'bass', title: 'Bells', icon: 'sparkle', bpm: 72, roots: ['E', 'A', 'D', 'G'],
    says: ['Don’t press. Just touch.', 'whisper'],
    how: [['Right over the fret', 'Touch the string exactly above the metal of fret 12, 7 or 5.'], ['Pluck near the bridge', 'It rings brighter there.'], ['Then lift', 'Take the finger away and let it ring.']],
    cue: 'Touch the string right above the fret, don’t press',
    part: [n(0, 3, 12, 2, { harmonic: true }), n(2, 2, 12, 2, { harmonic: true }), n(4, 3, 7, 2, { harmonic: true }), n(6, 2, 7, 2, { harmonic: true }), n(8, 3, 5, 2, { harmonic: true }), n(10, 2, 5, 2, { harmonic: true }), n(12, 1, 7, 2, { harmonic: true }), n(14, 1, 12, 2, { harmonic: true })], end: n(16, 0, 12, 4, { harmonic: true }),
  },
  {
    id: 'bass-slap2', unit: 'b-slap', goals: ['timing'], technique: 'single', for: 'bass', title: 'A slap groove', icon: 'drum', bpm: 84, roots: ['E', 'E', 'G', 'A'], feel: 'funk',
    says: ['Thumb, ghost, pop. Now it’s a party.', 'headbang'],
    how: [['Thumb on the beat', 'The slap is your kick drum.'], ['Ghost with the thumb', 'Slap the muted string for the quick ones in between.'], ['Pop on two and four', 'Right where the snare is.']],
    cue: 'Slap, ghost ghost, pop',
    part: bars([[0, 0], [0, 0], [0, 3], [0, 5]], (b, [s, f]) => [0, 2].flatMap((h) => [n(b + h, s, f, 0.5, { slap: true }), n(b + h + 0.5, s, f, 0.25, { slap: true, mute: true }), n(b + h + 0.75, s, f, 0.25, { slap: true, mute: true }), n(b + h + 1, s + 2, f + 2, 0.5, { pop: true }), n(b + h + 1.5, s, f, 0.5, { slap: true })])), end: n(16, 0, 0, 4, { slap: true }),
  },
];
