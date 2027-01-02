/**
 * The App tour's words and pictures (data only; tour.js draws it).
 * A stop: its headline, its line, the stamp's word, Encore's pose and its features.
 * A feature: [name, line, picture, place]. A place is a name tour.js knows how to open.
 * head: one or two rows of [words, size, width %], each row stretched to the page's width.
 * rows: how many features sit on each row of the bill.
 */

export const STOPS = [
  {
    short: 'Play', head: [['PLAY', 222, 69]], line: 'Pick a song. Pick an instrument. The notes come to you.', word: 'PLAYED', encore: 'horns', rows: [1, 2, 2, 1],
    features: [
      ['Scored live', 'It hears every note. Yes, that one too.', 'road-guitar', 'songs'],
      ['Watch it first', 'It plays, you look. On the highway or a real guitar.', 'road-watch', 'songs'],
      ['Any part out', 'Split a song and mute the guitarist. You’re the guitarist now.', 'road-parts', 'songs'],
      ['Bends and slides', 'The shape on the note shows you how far.', 'pic-bend', 'songs'],
      ['Capo songs', 'It shows you where, waits, and keeps the chords you know.', 'road-capo', 'songs'],
      ['Seven highways', 'Neon, frozen, on fire. Same song.', 'road-inferno', 'songs'],
    ],
  },
  {
    short: 'Everybody plays', head: [['EVERYBODY', 103, 62], ['PLAYS', 108, 124]], line: 'Guitar got here first. That’s all.', word: 'SWAPPED', encore: 'clap', rows: [2, 2, 1],
    features: [
      ['Guitar', 'Lead or rhythm. Both get to be loud.', 'road-guitar', 'playon'],
      ['Bass', 'Its own notes, its own tones. You’ll be felt.', 'road-bass', 'playon'],
      ['Drums', 'Any song, on a USB kit or your computer’s keys.', 'road-drums', 'drums'],
      ['Piano', 'Any song for two hands, plus 601 free pieces.', 'road-piano', 'piano'],
      ['Sing', 'Any microphone. Auto-tune for the tall notes.', 'road-sing', 'karaoke'],
    ],
  },
  {
    short: 'Learn', head: [['LEARN', 186, 62]], line: 'Ten good minutes beat an hour of noodling.', word: 'COACHED', encore: 'pointup', rows: [1, 2, 2, 1],
    features: [
      ['Coach', 'Picks today’s practice from how you’ve been playing.', 'page-coach', 'coach'],
      ['Lessons', 'Bends, slides, palm mutes. Short, with stars.', 'pic-bend', 'lessons'],
      ['Loop the hard bit', 'Starts slow, a little faster every time round.', 'road-loop', 'songs'],
      ['Slow it down', '25% to 150%. Same pitch. Nobody has to know.', 'road-speed', 'songs'],
      ['The Drop', 'Play E♭ and drop D songs without retuning.', 'pic-highway', 'drop'],
      ['Progress', 'Levels, streaks and trophies for turning up.', 'page-progress', 'progress'],
    ],
  },
  {
    short: 'Your sound', head: [['YOUR', 108, 125], ['SOUND', 108, 107]], line: 'Tone is in the fingers. And the fuzz.', word: 'TWEAKED', encore: 'shred', rows: [1, 2, 2],
    features: [
      ['Your rig', 'Drag the pedals, turn the knobs, hear it now.', 'page-tones', 'tones'],
      ['Real amps', 'Recordings of the real thing, one press each.', 'page-gear', 'amps'],
      ['Lab pedals', 'Fifty-eight strange ones. One does nothing at all.', 'page-gear', 'lab'],
      ['The MX-50', 'Ready-made sounds for when you just want to play.', 'page-play', 'mx50'],
      ['Twenty keys', 'Your tones on 1 to 0, and ten more with Shift.', 'page-tones', 'slots'],
    ],
  },
  {
    short: 'Make something', head: [['MAKE', 108, 125], ['SOMETHING', 101, 62]], line: 'No chart. No rules. Just volume.', word: 'JAMMED', encore: 'present', rows: [1, 1, 2, 1],
    features: [
      ['Record a riff', 'Play it once. It comes back as a highway.', 'road-riff', 'riff'],
      ['Drums and looper', 'Seventeen beats that never rush.', 'page-play', 'looper'],
      ['Play over a song', 'Their band, your solo.', 'road-synthwave', 'backing'],
      ['Record a video', 'You, the highway and the sound, in one clip.', 'road-frozen', 'songs'],
      ['Backstage', 'Show a clip, steal a tone. Politely.', 'page-greenroom', 'backstage'],
    ],
  },
  {
    short: 'The big stage', head: [['THE BIG', 108, 95], ['STAGE', 108, 119]], line: 'Now make it yours.', word: 'ENCORE', encore: 'whisper', rows: [1, 2, 1],
    features: [
      ['Quest headset', 'The highway in your room. Mind the furniture.', 'pic-vr', 'quest'],
      ['Discover', 'Finds the songs you’re missing and fetches them.', 'page-discover', 'discover'],
      ['Looks', 'Twenty-two coats of paint. No smell.', 'page-looks', 'looks'],
      ['Go to', 'Ctrl K. Type anything. You’re there.', 'page-goto', 'goto'],
    ],
  },
];

// The last page's bill: [size, width %, star, [name, line, place, stop it stamps], ...]
export const BILL = [
  [50, 66, '★', ['The highway', 'The notes come to you. It hears every one.', 'songs', 0]],
  [40, 70, '★', ['Guitar', 'Lead or rhythm. Both get to be loud.', 'playon', 1], ['Bass', 'Its own notes, its own tones. You’ll be felt.', 'playon', 1], ['Drums', 'Any song, on a USB kit or your computer’s keys.', 'drums', 1]],
  [40, 70, '★', ['Piano', 'Any song for two hands, plus 601 free pieces.', 'piano', 1], ['Singing', 'Any microphone. Auto-tune if you need it. You might.', 'karaoke', 1]],
  [26, 70, '•', ['Coach', 'Picks today’s practice from how you’ve been playing.', 'coach', 2], ['Stems', 'Split a song and mute the guitarist. You’re the guitarist now.', 'songs', 0], ['Tones', 'Every song brings its own. Keep the good ones.', 'tones', 3], ['Jam', 'No chart. No rules. Just volume.', 'jam', 4], ['Quest', 'The highway in your room. Mind the furniture.', 'quest', 5]],
  [23, 70, '•', ['Record a riff', 'Play it once. It comes back as a highway.', 'riff', 4], ['Real amps', 'Recordings of the real thing, one press each.', 'amps', 3], ['Lab pedals', 'Fifty-eight strange ones. One does nothing at all.', 'lab', 3]],
  [19, 70, '•', ['watch on a real guitar', 'See it played on a real guitar, finger by finger.', 'songs', 0], ['capo songs', 'It shows you where, waits, and keeps the chords you know.', 'songs', 0], ['looper', 'Seventeen beats that never rush.', 'looper', 4], ['MX-50', 'Ready-made sounds for when you just want to play.', 'mx50', 3]],
  [19, 70, '•', ['the Drop', 'Play E♭ and drop D songs without retuning.', 'drop', 2], ['tuner', 'Press U. Trust me.', 'tuner', 0], ['score attack', 'Full speed, a multiplier, a top ten with only you in it.', 'songs', 0], ['riff repeater', 'The hard bit, slower, until it isn’t.', 'songs', 2], ['the Lab', 'The whole rig, big. Nothing’s kept until you say so.', 'tones', 3]],
  [19, 70, '•', ['discover', 'Finds the songs you’re missing and fetches them.', 'discover', 5], ['backstage', 'Show a clip, steal a tone. Politely.', 'backstage', 4], ['progress', 'Levels, streaks and trophies for turning up.', 'progress', 2], ['sheet music', '601 free pieces, first steps to Liszt.', 'piano', 1], ['karaoke', 'The singer’s out. You’re in.', 'karaoke', 1]],
  [19, 70, '•', ['auto-tune', 'Any microphone. Auto-tune if you need it. You might.', 'karaoke', 1], ['looks', 'Twenty-two coats of paint. No smell.', 'looks', 5], ['go to', 'Ctrl K. Type anything. You’re there.', 'goto', 5], ['ocarina', 'Nineteen Zelda songs, finger by finger.', 'ocarina', 4], ['tab and waveform', 'Drag over the hard bars and they loop.', 'songs', 0]],
];
