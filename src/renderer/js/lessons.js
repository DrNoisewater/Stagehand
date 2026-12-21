/**
 * 4.37: Lessons. Short songs made to teach one technique each (Rocksmith has its own; these are
 * ours), played on the real highway with the real scoring, like the timing check. Each has three
 * levels (Slow, Steady, Full speed), a backing band, and a guide guitar or bass that plays the part
 * exactly as charted: the bends bend, the slides slide, the vibrato wobbles. "Watch it" plays the
 * guide loud and doesn't score; "Play it" turns the guide down and scores you.
 *
 * Pure: no DOM, no audio device. The highway plays them (highway.js startTraining with a lesson),
 * the Coach lists them and picks one for your weakest technique (coach.js, coach-math.js).
 *
 *   LESSONS · lessonsFor(kind) · lessonChart(lesson, level, kind, tuning, cents)
 *   lessonAudio(tab, { guide, sr }) · progress() · saveResult(id, level, acc) · stars(acc)
 *   lessonFor(technique, kind) · LEVELS
 *
 * 4.60: the full set (lessonbook.js) in units, from first notes to sweeps; each lesson's goals say what
 * the Coach's ear (technique.js) marks besides the notes. A lesson can also be made on the spot: a fresh
 * drill, or a lick cut out of one of your own songs (lessonmaker.js).
 */
import { tuningName } from './tuning.js';
import { kick, hat, snare, sticks, room, random, toWav } from './training-song.js';
import { linkChains, tremoloRate } from './performance-math.js';
import { findSpots, wantAt } from './technique.js';
import { MORE, UNITS, n, ch, eighths } from './lessonbook.js';

export const LEVELS = [
  { n: 1, name: 'Slow', speed: 0.7 },
  { n: 2, name: 'Steady', speed: 0.85 },
  { n: 3, name: 'Full speed', speed: 1 },
];
export const PASS = 0.8; // to open the next level
const START = 1.0; // the count-in starts here
const OPEN = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };
const ROOT = { A: 45, 'A#': 46, B: 47, C: 48, 'C#': 49, D: 50, 'D#': 51, E: 40, F: 41, 'F#': 42, G: 43, 'G#': 44 }; // a low octave, guitar range

// chord shapes, low string first (−1: not played)
const SHAPES = {
  E5: [0, 2, 2, -1, -1, -1], G5: [3, 5, 5, -1, -1, -1], A5: [5, 7, 7, -1, -1, -1], C5: [-1, 3, 5, 5, -1, -1],
  G: [3, 2, 0, 0, 0, 3], C: [-1, 3, 2, 0, 1, 0], D: [-1, -1, 0, 2, 3, 2], Em: [0, 2, 2, 0, 0, 0], Am: [-1, 0, 2, 2, 1, 0],
  // 4.60
  E: [0, 2, 2, 1, 0, 0], A: [-1, 0, 2, 2, 2, 0], Dm: [-1, -1, 0, 2, 3, 1], F: [1, 3, 3, 2, 1, 1], Bm: [-1, 2, 4, 4, 3, 2], Fm: [1, 3, 3, 1, 1, 1],
  'A barre': [5, 7, 7, 6, 5, 5], 'Am barre': [5, 7, 7, 5, 5, 5], 'G barre': [3, 5, 5, 4, 3, 3], 'D barre': [-1, 5, 7, 7, 7, 5], 'C barre': [-1, 3, 5, 5, 5, 3], 'Bb barre': [6, 8, 8, 7, 6, 6],
  D5: [-1, 5, 7, 7, -1, -1], F5: [1, 3, 3, -1, -1, -1], B5: [-1, 2, 4, 4, -1, -1], Bb5: [6, 8, 8, -1, -1, -1],
  'E9': [-1, 7, 6, 7, 7, -1], 'Am7': [5, -1, 5, 5, 5, -1], 'D9': [-1, 5, 4, 5, 5, -1],
  'A top': [-1, -1, -1, 6, 5, 5], 'D top': [-1, -1, -1, 7, 7, 5], 'E top': [-1, -1, -1, 9, 9, 7],
};


/**
 * Each lesson: the technique it trains (the score card's kinds: single, chord, bend, slide, legato,
 * sustain), who it's for, what Encore says, how to do it (three steps), the cue on the highway,
 * its full-speed tempo, the root of each bar for the band, and the part (beats from the first bar).
 */
const FIRST = [
  // ------------------------------------------------------------- guitar --
  {
    id: 'picking', technique: 'single', for: 'guitar', title: 'Alternate picking', icon: 'guitar', bpm: 100, roots: ['A', 'A'],
    says: ['Down, up, down, up. The pick never rests.', 'headbang'],
    how: [['Down, then up', 'Every note on the beat is a down-stroke, every note between is an up-stroke.'], ['Small moves', 'Keep the pick close to the strings: a little flick from the wrist.'], ['One finger per fret', 'Your first finger on the 5th fret, the others follow.']],
    cue: 'Even eighth notes: down, up, down, up',
    part: [n(0, 0, 5, 0.5), n(0.5, 0, 8, 0.5), n(1, 1, 5, 0.5), n(1.5, 1, 7, 0.5), n(2, 2, 5, 0.5), n(2.5, 2, 7, 0.5), n(3, 3, 5, 0.5), n(3.5, 3, 7, 0.5),
      n(4, 3, 7, 0.5), n(4.5, 3, 5, 0.5), n(5, 2, 7, 0.5), n(5.5, 2, 5, 0.5), n(6, 1, 7, 0.5), n(6.5, 1, 5, 0.5), n(7, 0, 8, 0.5), n(7.5, 0, 5, 0.5)],
    end: n(8, 1, 7, 4),
  },
  {
    id: 'power', technique: 'chord', for: 'guitar', title: 'Power chords', icon: 'amp', bpm: 96, roots: ['E', 'G', 'A', 'C'],
    says: ['Two fingers, three strings, all the noise.', 'fistpump'],
    how: [['The shape', 'First finger on the root, ring finger two frets up on the next string, pinky under it.'], ['Mute the rest', 'Let your first finger rest lightly on the strings you don’t play.'], ['Move it as one', 'Keep the shape and slide your whole hand to the next chord.']],
    cue: 'Power chords: keep the shape, move the hand',
    part: [ch(0, 'E5', 1), ch(1, 'E5', 1), ch(2, 'E5', 2), ch(4, 'G5', 1), ch(5, 'G5', 1), ch(6, 'G5', 2), ch(8, 'A5', 1), ch(9, 'A5', 1), ch(10, 'A5', 2), ch(12, 'C5', 1), ch(13, 'C5', 1), ch(14, 'C5', 2)],
    end: ch(16, 'E5', 4),
  },
  {
    id: 'chords', technique: 'chord', for: 'guitar', title: 'Open chords', icon: 'music', bpm: 84, roots: ['G', 'E', 'C', 'D'],
    says: ['G, Em, C, D. Half the songs ever written.', 'conduct'],
    how: [['Get there early', 'Start moving to the next chord on the last beat of the one before.'], ['Fingertips', 'Press with the tips, just behind the fret, so every string rings.'], ['Strum through', 'Keep strumming even if a chord isn’t quite there yet: the rhythm matters most.']],
    cue: 'Change chords every bar: get there early',
    part: [ch(0, 'G', 2), ch(2, 'G', 2), ch(4, 'Em', 2), ch(6, 'Em', 2), ch(8, 'C', 2), ch(10, 'C', 2), ch(12, 'D', 2), ch(14, 'D', 2)],
    end: ch(16, 'G', 4),
  },
  {
    id: 'legato', technique: 'legato', for: 'guitar', title: 'Hammer-ons and pull-offs', icon: 'repeat', bpm: 84, roots: ['A', 'A'],
    says: ['Pick once, play twice. Let the fingers do the work.', 'conduct'],
    how: [['Hammer-on', 'Pick the first note, then bring a finger down hard on the higher fret: no second pick.'], ['Pull-off', 'With both fingers down, pick, then flick the top finger off sideways so the lower note sounds.'], ['Keep them even', 'The second note should be as loud as the first.']],
    cue: 'Pick the first note only: hammer on, pull off',
    part: [n(0, 3, 5, 0.5), n(0.5, 3, 7, 0.5, { hammerOn: true }), n(1, 3, 7, 0.5), n(1.5, 3, 5, 0.5, { pullOff: true }), n(2, 4, 5, 0.5), n(2.5, 4, 8, 0.5, { hammerOn: true }), n(3, 4, 8, 0.5), n(3.5, 4, 5, 0.5, { pullOff: true }),
      n(4, 2, 5, 0.5), n(4.5, 2, 7, 0.5, { hammerOn: true }), n(5, 2, 7, 0.5), n(5.5, 2, 5, 0.5, { pullOff: true }), n(6, 3, 5, 0.5), n(6.5, 3, 7, 0.5, { hammerOn: true }), n(7, 3, 7, 0.5), n(7.5, 3, 5, 0.5, { pullOff: true })],
    end: n(8, 3, 7, 4),
  },
  {
    id: 'slides', technique: 'slide', for: 'guitar', title: 'Slides', icon: 'fit', bpm: 80, roots: ['A', 'A', 'D', 'A'],
    says: ['Keep the pressure on and glide. Don’t lift.', 'beckon'],
    how: [['Pick, then glide', 'Pick the note and slide the same finger to the new fret without lifting it.'], ['Keep pressing', 'Press just as hard all the way, or the note dies on the way.'], ['Stop on the fret', 'Land right behind the new fret so it rings in tune.']],
    cue: 'Pick, keep pressing, glide to the new fret',
    part: [n(0, 3, 5, 2, { slideTo: 7 }), n(2, 3, 7, 1), n(3, 3, 5, 1), n(4, 4, 5, 2, { slideTo: 8 }), n(6, 4, 8, 2), n(8, 3, 9, 2, { slideTo: 7 }), n(10, 3, 7, 2), n(12, 2, 7, 2, { slideTo: 9 }), n(14, 2, 9, 2)],
    end: n(16, 3, 7, 4),
  },
  {
    id: 'bends', technique: 'bend', for: 'guitar', title: 'Bends', icon: 'sparkle', bpm: 72, roots: ['A', 'A', 'D', 'A'],
    says: ['Push the string up till it sings the next note. Climb to the gold bar.', 'sing'],
    how: [['Three fingers', 'Fret with your ring finger and put the two fingers behind it on the string too: they all push.'], ['Push from the wrist', 'Turn your wrist like a door handle; don’t just push with the fingers.'], ['How far', 'Half: one fret higher. Full: two frets higher. The ladder on the note shows it.']],
    cue: 'Bend up to the gold bar and hold it there',
    part: [n(0, 3, 7, 2, { bend: 1 }), n(2, 3, 7, 2, { bend: 2 }), n(4, 4, 8, 2, { bend: 2 }), n(6, 4, 10, 2), n(8, 3, 7, 4, { bend: 2, release: true }), n(12, 3, 5, 2), n(14, 2, 7, 2)],
    end: n(16, 3, 7, 4, { bend: 2 }),
  },
  {
    id: 'vibrato', technique: 'sustain', for: 'guitar', title: 'Vibrato', icon: 'mic', bpm: 72, roots: ['A', 'G', 'A', 'A'],
    says: ['Make it sing. A little wobble, nice and even.', 'sing'],
    how: [['Small bends', 'Bend the note up a little and let it back, again and again, about five times a second.'], ['From the wrist', 'Rock your wrist; your thumb can rest over the top of the neck.'], ['The wave', 'A wave on the highway note means vibrato.']],
    cue: 'Hold the note and shake it: small and even',
    part: [n(0, 4, 5, 4, { vibrato: true }), n(4, 3, 7, 4, { vibrato: true }), n(8, 4, 8, 2), n(10, 4, 5, 2, { vibrato: true }), n(12, 3, 7, 4, { bend: 2, vibrato: true })],
    end: n(16, 4, 5, 4, { vibrato: true }),
  },
  {
    id: 'palm', technique: 'single', for: 'guitar', title: 'Palm muting', icon: 'volume', bpm: 112, roots: ['E', 'E', 'G', 'A'],
    says: ['Chug, chug, chug. Then let the chord ring.', 'headbang'],
    how: [['The edge of your hand', 'Rest the side of your picking hand on the strings right where they meet the bridge.'], ['Not too far in', 'Too far forward and the note disappears; you want a tight thud with a little pitch.'], ['Lift for the chord', 'Lift your hand off for the chord at the end of each bar so it rings.']],
    cue: 'PM: palm on the strings at the bridge',
    part: [...eighths(0, 6, 0, 0, { palmMute: true }), ch(3, 'E5', 1, { accent: true }), ...eighths(4, 6, 0, 0, { palmMute: true }), ch(7, 'G5', 1, { accent: true }), ...eighths(8, 6, 0, 0, { palmMute: true }), ch(11, 'A5', 1, { accent: true }), ...eighths(12, 6, 0, 0, { palmMute: true }), ch(15, 'G5', 1, { accent: true })],
    end: ch(16, 'E5', 4),
  },
  {
    id: 'tremolo', technique: 'sustain', for: 'guitar', title: 'Tremolo picking', icon: 'drum', bpm: 90, roots: ['A', 'F', 'G', 'A'],
    says: ['As fast as you can, as steady as you can.', 'headbang'],
    how: [['Loose wrist', 'Pick down and up as fast as you can, from a loose wrist, not the arm.'], ['Tiny pick moves', 'Barely past the string each way.'], ['Steady first', 'Even is better than fast. Speed comes.']],
    cue: 'Pick as fast as you can on each held note',
    part: [n(0, 5, 5, 4, { tremolo: true }), n(4, 5, 8, 4, { tremolo: true }), n(8, 4, 8, 4, { tremolo: true }), n(12, 5, 5, 4, { tremolo: true })],
    end: n(16, 5, 5, 4),
  },
  {
    id: 'sustain', technique: 'sustain', for: 'guitar', title: 'Let it ring', icon: 'clock', bpm: 76, roots: ['A', 'A', 'C', 'C'],
    says: ['Pick it and let it breathe. No rushing.', 'nod'],
    how: [['Hold it down', 'Keep each finger pressed until the next note, so the notes ring into each other.'], ['Arched fingers', 'Come down on your fingertips so you don’t touch the string below.'], ['Count it', 'Let each note ring for its whole tail on the highway.']],
    cue: 'Let every note ring for its whole tail',
    part: [n(0, 1, 0, 2), n(2, 2, 2, 2), n(4, 3, 2, 2), n(6, 4, 1, 2), n(8, 1, 3, 2), n(10, 2, 2, 2), n(12, 3, 0, 2), n(14, 4, 1, 2)],
    end: n(16, 5, 0, 4),
  },
  // --------------------------------------------------------------- bass --
  {
    id: 'bass-roots', technique: 'single', for: 'bass', title: 'Root notes', icon: 'guitar', bpm: 96, roots: ['A', 'F', 'C', 'G'],
    says: ['Lock in with the kick. You and the drummer are the band.', 'nod'],
    how: [['On the beat', 'One note on every beat, with the kick drum.'], ['Two fingers', 'Alternate your first and second fingers, or pick down every time.'], ['Stop the ring', 'Lift the fretting finger a little at the end of each note.']],
    cue: 'One note on every beat, with the kick',
    part: [n(0, 1, 0, 1), n(1, 1, 0, 1), n(2, 1, 0, 1), n(3, 1, 0, 1), n(4, 0, 1, 1), n(5, 0, 1, 1), n(6, 0, 1, 1), n(7, 0, 1, 1), n(8, 1, 3, 1), n(9, 1, 3, 1), n(10, 1, 3, 1), n(11, 1, 3, 1), n(12, 0, 3, 1), n(13, 0, 3, 1), n(14, 0, 3, 1), n(15, 0, 3, 1)],
    end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-octaves', technique: 'single', for: 'bass', title: 'Octaves', icon: 'music', bpm: 92, roots: ['A', 'F', 'C', 'G'],
    says: ['Low, high, low, high. Instant disco.', 'fistpump'],
    how: [['The shape', 'Root with your first finger, the octave two strings up and two frets higher with your ring finger or pinky.'], ['Skip the string', 'Mute the string in between with the underside of your first finger.'], ['Bounce', 'Eighth notes: low on the beat, high in between.']],
    cue: 'Root on the beat, octave in between',
    part: [0, 1, 2, 3].flatMap((bar) => {
      const [s, f] = [[1, 0], [0, 1], [1, 3], [0, 3]][bar];
      return Array.from({ length: 4 }, (_, i) => [n(bar * 4 + i, s, f, 0.5), n(bar * 4 + i + 0.5, s + 2, f + 2, 0.5)]).flat();
    }),
    end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-walk', technique: 'single', for: 'bass', title: 'Roots and fifths', icon: 'compass', bpm: 92, roots: ['A', 'C', 'G', 'E'],
    says: ['Root, fifth, octave, fifth. The bass player’s best friend.', 'conduct'],
    how: [['The box', 'Root, then the fifth: one string up, two frets higher. The octave: two strings up, two frets higher.'], ['One finger per fret', 'Keep your hand still and let the fingers reach.'], ['Walk it', 'Root, fifth, octave, fifth: one each beat.']],
    cue: 'Root, fifth, octave, fifth: one each beat',
    part: [[1, 0], [1, 3], [0, 3], [0, 0]].flatMap(([s, f], bar) => [n(bar * 4, s, f, 1), n(bar * 4 + 1, s + 1, f + 2, 1), n(bar * 4 + 2, s + 2, f + 2, 1), n(bar * 4 + 3, s + 1, f + 2, 1)]),
    end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-slides', technique: 'slide', for: 'bass', title: 'Slides', icon: 'fit', bpm: 80, roots: ['A', 'A', 'D', 'A'],
    says: ['Glide into it. Keep the pressure on.', 'beckon'],
    how: [['Pick, then glide', 'Pluck and slide the same finger to the new fret without lifting it.'], ['Keep pressing', 'Press all the way, or the note dies.'], ['Land on time', 'Arrive on the next beat.']],
    cue: 'Pluck, keep pressing, glide to the new fret',
    part: [n(0, 1, 5, 2, { slideTo: 7 }), n(2, 1, 7, 2), n(4, 2, 5, 2, { slideTo: 7 }), n(6, 2, 7, 2), n(8, 2, 7, 2, { slideTo: 5 }), n(10, 2, 5, 2), n(12, 1, 7, 2, { slideTo: 5 }), n(14, 1, 5, 2)],
    end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-legato', technique: 'legato', for: 'bass', title: 'Hammer-ons and pull-offs', icon: 'repeat', bpm: 84, roots: ['A', 'D', 'A', 'A'],
    says: ['Pluck once, play twice.', 'conduct'],
    how: [['Hammer-on', 'Pluck, then bring a finger down hard on the higher fret.'], ['Pull-off', 'Both fingers down, pluck, then flick the top finger off.'], ['Even', 'The second note as loud as the first.']],
    cue: 'Pluck the first note only: hammer on, pull off',
    part: [n(0, 2, 5, 1), n(1, 2, 7, 1, { hammerOn: true }), n(2, 2, 7, 1), n(3, 2, 5, 1, { pullOff: true }), n(4, 1, 5, 1), n(5, 1, 7, 1, { hammerOn: true }), n(6, 1, 7, 1), n(7, 1, 5, 1, { pullOff: true }),
      n(8, 2, 5, 1), n(9, 2, 7, 1, { hammerOn: true }), n(10, 2, 7, 1), n(11, 2, 5, 1, { pullOff: true }), n(12, 1, 5, 1), n(13, 1, 7, 1, { hammerOn: true }), n(14, 1, 7, 1), n(15, 1, 5, 1, { pullOff: true })],
    end: n(16, 1, 5, 4),
  },
  {
    id: 'bass-slap', technique: 'single', for: 'bass', title: 'Slap and pop', icon: 'sparkle', bpm: 80, roots: ['E', 'E', 'A', 'A'],
    says: ['Thump the low one, snap the high one. Funky.', 'headbang'],
    how: [['Slap', 'Bounce the side of your thumb off the low string, right at the end of the neck.'], ['Pop', 'Hook your first finger under the higher string and snap it so it hits the frets.'], ['Loose', 'Let the thumb bounce off like a drumstick.']],
    cue: 'S: slap with the thumb · P: pop with a finger',
    part: [0, 1, 2, 3].flatMap((bar) => {
      const [s, f] = bar < 2 ? [0, 0] : [1, 0];
      return Array.from({ length: 4 }, (_, i) => [n(bar * 4 + i, s, f, 0.5, { slap: true }), n(bar * 4 + i + 0.5, s + 2, f + 2, 0.5, { pop: true })]).flat();
    }),
    end: n(16, 0, 0, 4, { slap: true }),
  },
  {
    id: 'bass-palm', technique: 'single', for: 'bass', title: 'Palm muting', icon: 'volume', bpm: 104, roots: ['A', 'F', 'C', 'G'],
    says: ['Short and punchy. Thud, thud, thud.', 'nod'],
    how: [['Hand on the bridge', 'Rest the side of your plucking hand on the strings at the bridge.'], ['Pluck with the thumb', 'Or a pick: a short, round thud.'], ['Lift at the end', 'Let the last note of each bar ring.']],
    cue: 'PM: palm on the strings at the bridge',
    part: [[1, 0], [0, 1], [1, 3], [0, 3]].flatMap(([s, f], bar) => eighths(bar * 4, 8, s, f, { palmMute: true })),
    end: n(16, 1, 0, 4),
  },
  {
    id: 'bass-sustain', technique: 'sustain', for: 'bass', title: 'Let it ring', icon: 'clock', bpm: 76, roots: ['A', 'F', 'C', 'G'],
    says: ['Big, long notes. The floor shakes.', 'bow'],
    how: [['Hold it down', 'Keep pressing until the very end of the tail.'], ['Then stop it', 'Lift the finger gently, or touch the string with your plucking hand, as the next note comes.'], ['Count', 'Four beats each.']],
    cue: 'Four beats each: hold it to the end of the tail',
    part: [n(0, 1, 0, 4), n(4, 0, 1, 4), n(8, 1, 3, 4), n(12, 0, 3, 4)],
    end: n(16, 1, 0, 4),
  },
];

// 4.60: where each of the first lessons sits, and what the ear listens for in it
const PLACE = {
  picking: ['start', ['timing']], power: ['rhythm', []], chords: ['rhythm', []], legato: ['smooth', ['legato']], slides: ['smooth', ['sustain']], bends: ['sing', ['bend']],
  vibrato: ['sing', ['vibrato']], palm: ['heavy', ['mute']], tremolo: ['heavy', ['tremolo']], sustain: ['start', ['sustain']],
  'bass-roots': ['b-start', ['timing']], 'bass-octaves': ['b-groove', []], 'bass-walk': ['b-lines', []], 'bass-slides': ['b-colour', ['sustain']], 'bass-legato': ['b-colour', ['legato']], 'bass-slap': ['b-slap', []], 'bass-palm': ['b-colour', ['mute']], 'bass-sustain': ['b-start', ['sustain']],
};
for (const l of FIRST) [l.unit, l.goals] = PLACE[l.id];
export { UNITS };
/** Every lesson, in the order the path goes. */
export const LESSONS = UNITS.flatMap((u) => [...FIRST, ...MORE].filter((l) => l.unit === u.id).sort((a, b) => (u.order || []).indexOf(a.id) - (u.order || []).indexOf(b.id)));
export const lessonById = (id) => LESSONS.find((l) => l.id === id) || null;
/** The skill a lesson trains, as the Coach names them (technique.js SKILLS). */
export const skillOf = (l) => l.skill || ((l.goals || []).find((g) => g !== 'timing' && !(g === 'sustain' && l.technique === 'slide')) ?? l.technique);
/** The lessons for one skill, easiest first. */
export const lessonsForSkill = (skill, kind) => lessonsFor(kind).filter((l) => skillOf(l) === skill || (skill === 'timing' && (l.goals || []).includes('timing')));

/** The lessons for guitar or bass. */
export function lessonsFor(kind) {
  return LESSONS.filter((l) => l.for === kind);
}
/** The lesson that trains a technique (the score card's kind), for guitar or bass. */
export function lessonFor(technique, kind) {
  // the main one for it (the first set), else any
  return FIRST.find((l) => l.for === kind && l.technique === technique) || lessonsFor(kind).find((l) => l.technique === technique) || null;
}

const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * The lesson as a part for the highway, in the same shape as a real song's (like trainingChart).
 * Played twice through, then its last note. Frets follow your tuning so it stays in key with the band.
 */
export function lessonChart(lesson, level = 1, kind = 'guitar', tuning = [], cents = 0) {
  if (lesson.slice) return sliceChart(lesson, level); // a lick out of one of your songs
  const bass = kind === 'bass';
  const strings = bass ? 4 : 6;
  const lv = lesson.fresh ? { speed: 1 } : LEVELS[Math.max(0, Math.min(2, level - 1))];
  const bpm = lesson.bpm * lv.speed;
  const beat = 60 / bpm;
  const tun = Array.from({ length: 6 }, (_, i) => (i < strings ? Math.round(Number(tuning[i]) || 0) : 0));
  const fretFor = (s, f) => {
    const g = f + (tun[3] - tun[s]);
    return g >= 0 && g <= 24 ? g : f;
  };
  // beats in one time through: whole bars, as long as the part is. 4.60: it was always four bars, so a
  // two-bar lesson (alternate picking, hammer-ons) left you two empty bars in the middle
  const span = Math.max(4, Math.ceil((Math.max(...lesson.part.map((e) => e.b + e.len)) - 0.01) / 4) * 4);
  const loops = Math.max(2, Math.round(32 / span));
  const events = [];
  for (let k = 0; k < loops; k++) for (const e of lesson.part) events.push({ ...e, b: e.b + k * span });
  if (lesson.end) events.push({ ...lesson.end, b: loops * span });
  const T = (b) => r3(START + (4 + b) * beat); // a bar of sticks first
  const notes = [];
  const chordEvents = [];
  const chords = [];
  const chordIdx = (name) => {
    let i = chords.findIndex((c) => c.name === name);
    if (i < 0) {
      const fr = (SHAPES[name] || []).slice(0, strings).map((f, s) => (f < 0 ? -1 : fretFor(s, f)));
      chords.push({ name: name.replace('5', '5'), frets: [...fr, ...Array(6 - fr.length).fill(-1)], fingers: Array(6).fill(-1), arpeggio: false });
      i = chords.length - 1;
    }
    return i;
  };
  const techOf = (e) => {
    const o = {};
    for (const k of ['hammerOn', 'pullOff', 'palmMute', 'mute', 'vibrato', 'tremolo', 'slap', 'pop', 'accent', 'tap', 'harmonic', 'pinchHarmonic']) if (e[k]) o[k] = true;
    return o;
  };
  for (const e of events) {
    const t = T(e.b);
    const sus = e.len >= 1 ? r3((e.len - 0.25) * beat) : 0;
    if (e.chord) {
      const idx = chordIdx(e.chord);
      const st = chords[idx].frets.map((f, s) => (f >= 0 ? { s, f, ...techOf(e) } : null)).filter(Boolean);
      chordEvents.push({ t, chord: idx, sus, strings: st });
      continue;
    }
    if (e.s >= strings) continue;
    const note = { t, s: e.s, f: fretFor(e.s, e.f), sus, ...techOf(e) };
    if (e.slideTo !== undefined) note.slideTo = fretFor(e.s, e.slideTo);
    if (e.curve) {
      // 4.60: the bend drawn out: [[beats from the note, half steps], …] ([0, 2] first: bent before you pick)
      note.bend = Math.max(...e.curve.map((p) => p[1]));
      note.bends = e.curve.map(([at, step]) => ({ t: r3(Math.min(t + sus, t + at * beat)), step }));
    } else if (e.bend) {
      note.bend = e.bend;
      const up = r3(t + Math.max(0.12, sus * 0.3));
      note.bends = [{ t: up, step: e.bend }];
      if (e.release) note.bends.push({ t: r3(t + sus * 0.6), step: e.bend }, { t: r3(t + sus * 0.85), step: 0 });
    }
    if (e.vib) note.vib = e.vib;
    notes.push(note);
    if (e.shake) {
      // hold it still first, then shake it: the shaken part is held on from the note (picked once)
      const at = r3(t + e.shake * beat);
      const kept = (note.bends || []).filter((p) => p.t < at);
      const rest = (note.bends || []).filter((p) => p.t >= at);
      note.sus = r3(at - t);
      note.linkNext = true;
      if (note.bends) note.bends = kept.length ? kept : [{ t: at, step: note.bend }];
      const held = { t: at, s: note.s, f: note.f, sus: r3(t + sus - at), vibrato: true, vib: e.vib || 2, linked: true };
      if (rest.length) Object.assign(held, { bends: rest, bend: note.bend });
      notes.push(held);
    }
  }
  const lastT = Math.max(...events.map((e) => T(e.b) + e.len * beat));
  const length = Math.ceil((lastT + 1.5) * 10) / 10;
  const beats = [];
  for (let i = 0; START + i * beat < length - 0.01; i++) beats.push({ t: r3(START + i * beat), m: i % 4 === 0 ? i / 4 : -1 });
  // where the hand sits: a four-fret window that moves with the hand, as in a real chart (not the whole neck);
  // a chord is one hand position (its lowest to highest fret), a slide counts where it lands
  const spots = [
    ...notes.filter((x) => !x.tap).flatMap((x) => [[x.t, [x.f]], ...(x.slideTo !== undefined ? [[r3(x.t + Math.max(0.05, x.sus)), [x.slideTo]]] : [])]),
    ...chordEvents.map((c) => [c.t, c.strings.map((x) => x.f)]),
  ].sort((a, b) => a[0] - b[0]);
  const anchors = [];
  for (const [t, fs] of spots) {
    const fr = fs.filter((f) => f > 0);
    if (!fr.length) continue; // open strings don't move the hand
    const lo = Math.min(...fr);
    const hi = Math.max(...fr);
    const cur = anchors[anchors.length - 1];
    if (cur && lo >= cur.fret && hi <= cur.fret + cur.width - 1) continue;
    if (cur) cur.end = t;
    anchors.push({ t, end: length, fret: lo, width: Math.max(4, hi - lo + 1) });
  }
  if (anchors.length) anchors[0].t = 0;
  else anchors.push({ t: 0, end: length, fret: 1, width: 4 });
  return {
    id: `lesson-${lesson.id}`,
    name: bass ? 'Bass' : 'Lead',
    type: bass ? 'bass' : 'lead',
    strings,
    tuning: tun,
    capo: 0,
    cents: Math.round(Number(cents) || 0),
    tuningName: tuningName(tun.slice(0, strings), kind),
    length,
    beats,
    bpm: r3(bpm),
    sections: [
      { name: 'intro', n: 1, start: r3(START), end: T(0) },
      ...Array.from({ length: loops }, (_, k) => ({ name: 'verse', n: k + 1, start: T(k * span), end: k === loops - 1 ? length : T((k + 1) * span) })),
    ],
    chords,
    notes: notes.sort((a, b) => a.t - b.t),
    chordEvents: chordEvents.sort((a, b) => a.t - b.t),
    anchors,
    handShapes: [],
    events: [],
    lyrics: [],
    songTones: null,
    training: true,
    lesson: { id: lesson.id, level, roots: lesson.roots, bpm, feel: lesson.feel || 'rock' },
  };
}

/** How fast a lick from a song goes at each level (of the song's own speed). */
export const SLICE_SPEED = { 1: 0.55, 2: 0.78, 3: 1 };
/**
 * A few bars of one of your songs as a lesson: sticks, then the bars three times over at the level's
 * speed, on the song's own beats. lesson.slice = { tab, from, to }.
 */
function sliceChart(lesson, level) {
  const { tab, from, to } = lesson.slice;
  const sp = SLICE_SPEED[level] || 1;
  const inside = tab.beats.filter((b) => b.t >= from - 0.01 && b.t < to - 0.01);
  const beat = inside.length > 1 ? (to - from) / inside.length / sp : 0.5;
  const t0 = START + 4 * beat;
  const span = (to - from) / sp;
  const loops = span < 5 ? 4 : 3;
  const out = { notes: [], chordEvents: [], beats: [], anchors: [], handShapes: [] };
  for (let i = 0; i < 4; i++) out.beats.push({ t: r3(START + i * beat), m: i ? -1 : 0 });
  for (let k = 0; k < loops; k++) {
    const T = (t) => r3(t0 + k * span + (t - from) / sp);
    const cut = (t, sus) => r3(Math.max(0, Math.min(sus || 0, to - t - 0.02)) / sp);
    // (a note held on from before the first bar has nothing to hold on to here: it's picked)
    const seen = new Set();
    const one = (x, t) => {
      const y = { ...x };
      if (x.bends) y.bends = x.bends.map((p) => ({ t: T(p.t < t - 0.05 ? t + p.t : p.t), step: p.step }));
      if (x.linked && !seen.has(x.s)) delete y.linked;
      seen.add(x.s);
      return y;
    };
    for (const x of tab.notes) if (x.t >= from - 0.005 && x.t < to - 0.02) out.notes.push({ ...one(x, x.t), t: T(x.t), sus: cut(x.t, x.sus) });
    for (const c of tab.chordEvents) if (c.t >= from - 0.005 && c.t < to - 0.02) out.chordEvents.push({ ...c, t: T(c.t), sus: cut(c.t, c.sus), strings: c.strings.map((x) => ({ ...one(x, c.t), ...(x.sus ? { sus: cut(c.t, x.sus) } : {}) })) });
    inside.forEach((b, i) => out.beats.push({ t: T(b.t), m: b.m >= 0 ? k * 100 + i + 1 : -1 }));
    for (const a of tab.anchors) if (a.end > from && a.t < to) out.anchors.push({ ...a, t: T(Math.max(a.t, from)), end: T(Math.min(a.end, to)) });
    for (const s of tab.handShapes || []) if (s.start >= from - 0.01 && s.start < to) out.handShapes.push({ ...s, start: T(s.start), end: T(Math.min(s.end, to)) });
  }
  const done = t0 + loops * span;
  const length = Math.ceil((done + 1.6) * 10) / 10;
  if (out.anchors.length) out.anchors[0].t = 0;
  else out.anchors.push({ t: 0, end: length, fret: 1, width: 4 });
  for (let t = done; t < length - 0.01; t += beat) out.beats.push({ t: r3(t), m: -1 });
  return {
    ...tab, ...out, id: `lesson-${lesson.id}`, length, bpm: r3(60 / beat), events: [], lyrics: [], songTones: null, tones: [], training: true,
    sections: [{ name: 'intro', n: 1, start: r3(START), end: r3(t0) }, ...Array.from({ length: loops }, (_, k) => ({ name: 'riff', n: k + 1, start: r3(t0 + k * span), end: k === loops - 1 ? length : r3(t0 + (k + 1) * span) }))],
    lesson: { id: lesson.id, level, roots: null, bpm: 60 / beat, feel: 'rock' },
  };
}

// ---------------------------------------------------------------- sound --
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * One plucked note with a moving pitch (additive: a few harmonics that die away), so the guide can
 * bend, slide, wobble and tremolo. pitch(t) gives the note (MIDI) t seconds in.
 */
function voice(out, sr, t0, len, pitch, o = {}) {
  const s0 = Math.round(t0 * sr);
  const total = Math.round((len + (o.rel ?? 0.06)) * sr);
  const H = o.harm ?? 6;
  const ph = new Float64Array(H + 1);
  const decay = o.decay ?? 1.6;
  const amp = o.amp ?? 0.5;
  for (let i = 0; i < total && s0 + i < out.length; i++) {
    const t = i / sr;
    const f = hz(pitch(t));
    let v = 0;
    for (let k = 1; k <= H; k++) {
      ph[k] += (2 * Math.PI * f * k) / sr;
      v += (Math.sin(ph[k]) / k) * Math.exp(-t * (1 / decay) * (1 + k * 0.45));
    }
    let env = Math.min(1, t / 0.004);
    // tremolo: a fresh pick each stroke
    if (o.tremolo) {
      const u = (t * o.tremolo) % 1;
      env *= 0.35 + 0.75 * Math.exp(-u * 2.2);
    }
    if (t > len) env *= Math.max(0, 1 - (t - len) / (o.rel ?? 0.06));
    // the pick (none on a hammer-on or pull-off)
    const click = o.click ? o.click * Math.exp(-t / 0.0025) * Math.sin(i * 1.7) : 0;
    out[s0 + i] += amp * env * v + click;
  }
}

/**
 * The lesson's audio for the song player: a bar of sticks, a drum groove, the band's roots
 * (a bass under guitar lessons, soft chords over bass ones), and the guide playing your part.
 * guide: how loud the guide is (1 for Watch it, ~0.3 for Play it). solo: the guide alone.
 */
export function lessonAudio(tab, { guide = 0.3, sr = 48000, solo = false } = {}) {
  const bassPart = tab.type === 'bass';
  const open = OPEN[bassPart ? 'bass' : 'guitar'];
  const cents = (tab.cents || 0) / 100;
  const shift = (Number(tab.tuning[3]) || 0) + cents; // the band follows your G string
  const beat = 60 / tab.lesson.bpm;
  const N = Math.ceil(tab.length * sr);
  const rand = random(4371);
  const L = new Float32Array(N);
  const R = new Float32Array(N);
  const kit = new Float32Array(N);
  const band = new Float32Array(N);
  const part = new Float32Array(N);
  // sticks, then a groove. rock: kick on 1 and 3, snare on 2 and 4, eighth-note hats; ballad: half time;
  // shuffle: swung hats; funk: sixteenth hats and a pushed kick; metal: a kick on every eighth
  for (let i = 0; i < 4; i++) sticks(kit, sr, START + i * beat, 0.8, rand);
  const first = START + 4 * beat;
  const end = tab.length - 1.4;
  const feel = tab.lesson.feel || 'rock';
  const at = tab.beats.filter((b) => b.t >= first - 0.01 && b.t < end);
  let inBar = -1;
  at.forEach((b, i) => {
    // (on the chart's own beats: a lick from a song follows that song)
    inBar = b.m >= 0 ? 0 : inBar + 1;
    const t = b.t;
    const len = (at[i + 1] ? at[i + 1].t : t + beat) - t;
    if (feel === 'ballad') {
      if (inBar === 0) kick(kit, sr, t, 0.85, rand);
      if (inBar === 2) snare(kit, sr, t, 0.4, rand);
    } else if (inBar % 2 === 0) kick(kit, sr, t, 0.9, rand);
    else snare(kit, sr, t, 0.45, rand);
    hat(kit, sr, t, 0.22, rand);
    if (feel === 'shuffle') hat(kit, sr, t + (len * 2) / 3, 0.16, rand);
    else if (feel === 'funk') {
      for (const [u, g] of [[0.25, 0.08], [0.5, 0.15], [0.75, 0.08]]) hat(kit, sr, t + len * u, g, rand);
      if (inBar === 2) kick(kit, sr, t + len * 0.5, 0.6, rand);
    } else hat(kit, sr, t + len / 2, 0.14, rand);
    if (feel === 'metal') kick(kit, sr, t + len / 2, 0.55, rand);
  });
  // the band: the root of each bar
  const roots = (tab.lesson.roots || []).map((r) => ROOT[r] ?? 45);
  for (let bar = 0; roots.length && first + bar * 4 * beat < end; bar++) {
    const t = first + bar * 4 * beat;
    const m = roots[bar % roots.length] + shift;
    if (bassPart) {
      // soft chords above (root, fifth, octave, tenth)
      for (const [iv, a] of [[12, 0.12], [19, 0.09], [24, 0.08], [28, 0.06]]) voice(band, sr, t, 4 * beat - 0.05, () => m + iv, { amp: a, harm: 3, decay: 2.5 });
    } else {
      voice(band, sr, t, 2 * beat - 0.05, () => m - 12, { amp: 0.42, harm: 4, decay: 1.2, click: 0.02 });
      voice(band, sr, t + 2 * beat, 2 * beat - 0.05, () => m - 12, { amp: 0.36, harm: 4, decay: 1.2, click: 0.02 });
    }
  }
  // the guide: your part, exactly as charted
  const midiOf = (s, f) => open[s] + (Number(tab.tuning[s]) || 0) + (f === 0 && tab.capo ? tab.capo : f) + cents;
  const BELL = { 12: 12, 7: 19, 5: 24 }; // what a natural harmonic sounds, above the open string
  const opts = (nt) => ({
    amp: bassPart ? 0.55 : 0.42,
    harm: bassPart ? 4 : 7,
    decay: nt.palmMute ? 0.09 : bassPart ? 1.2 : 1.6,
    click: nt.hammerOn || nt.pullOff ? 0 : nt.slap ? 0.12 : nt.pop ? 0.1 : 0.05,
    tremolo: nt.tremolo ? tremoloRate(tab.beats, nt.t) : 0,
    rel: nt.palmMute ? 0.02 : 0.06,
  });
  const lenOf = (nt, next) => Math.max(0.12, nt.sus > 0 ? nt.sus : Math.min(beat * 0.9, (next ?? nt.t + beat) - nt.t - 0.02));
  // each note as it should sound, bend for bend (a held-on part carries the note before on: no new pick)
  const T = tab.notes.map((x, i) => ({ id: i, t: x.t, sus: x.sus || 0, linked: !!x.linked, notes: [{ ...x, midi: 0 }] }));
  linkChains(T);
  const spots = new Map(findSpots(T).map((x) => [x.id, x]));
  T.forEach((tg, i) => {
    const nt = tg.notes[0];
    if (nt.linked && nt.parent) return;
    if (nt.mute) return void voice(part, sr, nt.t, 0.04, () => midiOf(nt.s, nt.f), { ...opts(nt), decay: 0.02, click: 0.12, rel: 0.01, amp: 0.2 });
    const next = T.slice(i + 1).find((x) => !x.linked);
    const last = (nt.chain || [])[(nt.chain || []).length - 1];
    const len = last ? last.t + (last.sus || 0) - nt.t : lenOf(nt, next ? next.t : null);
    const spot = spots.get(i) || { nt, segs: [{ nt, t: nt.t, end: nt.t + (nt.sus || len) }] };
    const m = midiOf(nt.s, nt.f) + (nt.harmonic && BELL[nt.f] ? BELL[nt.f] - nt.f : 0);
    voice(part, sr, nt.t, len, (t) => m + wantAt(spot, nt.t + t, true), opts(nt));
  });
  for (const ce of tab.chordEvents) {
    ce.strings.forEach((st, j) => (st.mute
      ? voice(part, sr, ce.t + j * 0.006, 0.03, () => midiOf(st.s, st.f), { ...opts(st), decay: 0.02, click: 0.05, rel: 0.01, amp: 0.1 })
      : voice(part, sr, ce.t + j * 0.012, Math.max(0.15, ce.sus || beat * 0.9), () => midiOf(st.s, st.f), { ...opts(st), amp: 0.22 })));
  }
  if (solo) for (const x of [kit, band]) x.fill(0);
  // mix: drums centre, band a little left, the guide a little right, a small room on it all
  const send = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const g = part[i] * guide;
    L[i] = kit[i] * 0.8 + band[i] * 0.85 + g * 0.75;
    R[i] = kit[i] * 0.8 + band[i] * 0.6 + g * 0.95;
    send[i] = band[i] * 0.3 + g * 0.35 + kit[i] * 0.1;
  }
  const wl = room(send, sr, 0);
  const wr = room(send, sr, 23);
  let peak = 0;
  for (let i = 0; i < N; i++) {
    L[i] += wl[i] * 0.4;
    R[i] += wr[i] * 0.4;
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
  const k = peak > 0 ? 1.6 / peak : 1;
  for (let i = 0; i < N; i++) {
    L[i] = 0.9 * Math.tanh(L[i] * k);
    R[i] = 0.9 * Math.tanh(R[i] * k);
  }
  return toWav(L, R, sr);
}

// ------------------------------------------------------------ progress --
const KEY = 'stagehand.lessons';
/** Your best per lesson and level: { id: { 1: acc, 2: acc, 3: acc } }. */
export function progress() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
}
export function saveResult(id, level, acc) {
  const p = progress();
  const o = (p[id] = p[id] || {});
  const best = o[level] === undefined || acc > o[level];
  if (best) o[level] = Math.round(acc * 1000) / 1000;
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch (_) {}
  return best;
}
/** Stars for a level: 80% one, 90% two, 97% three. */
export const stars = (acc) => (acc === undefined || acc === null ? 0 : acc >= 0.97 ? 3 : acc >= 0.9 ? 2 : acc >= PASS ? 1 : 0);
/** The level to play next: the first one not passed yet (3 when all are). */
export function nextLevel(id, p = progress()) {
  const o = p[id] || {};
  for (const lv of [1, 2, 3]) if (!(o[lv] >= PASS)) return lv;
  return 3;
}
