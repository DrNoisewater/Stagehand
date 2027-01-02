/**
 * Every setting by name: which page it's on, what it's called and what else people would type for
 * it. The search box in Settings reads this, and so does the jump box. Old page addresses
 * (settings('guitar') and the like) are turned into the new pages here.
 */

export const PAGES = [
  ['sound', 'Sound'],
  ['instruments', 'Instruments'],
  ['songs', 'Songs'],
  ['highway', 'Highway'],
  ['look', 'Look and screen'],
  ['storage', 'Storage and add-ons'],
  ['quest', 'Quest headset'],
  ['about', 'About and help'],
];
const NAMES = Object.fromEntries(PAGES);

/** Old page names: [new page, the part of it to show]. */
export const ADDRESS = {
  library: ['songs', 'sec-folders'],
  appearance: ['look', 'sec-look'],
  display: ['look', 'sec-screen'],
  guitar: ['instruments', 'sec-guitar'],
  amps: ['instruments', 'sec-amps'],
  playback: ['songs', 'sec-playing'],
  stems: ['storage', 'sec-split'],
  saving: ['storage', 'sec-saving'],
  storage: ['storage', null],
  quest: ['quest', null],
  about: ['about', null],
};

// [id, label, what it is, other words, big: too large to show among search results]
const ROWS = {
  sound: [
    ['speakers', 'Speakers', 'Where songs come out (speakers or headphones).', 'output device audio headphones sound out volume'],
    ['speakers-guitar', 'Speakers for your guitar', 'Where your guitar comes out, and the song while it’s plugged in.', 'output device audio headphones interface'],
    ['engine-speed', 'Sound engine speed', 'Fastest gives the lowest delay.', 'latency delay lag exclusive shared fastest asio'],
    ['late-speakers', 'Late speakers', 'Out of step with the notes? The notes can wait for your speakers.', 'latency delay lag bluetooth tv match sync timing'],
    ['buffer', 'Buffer', 'Pick Safe if you hear crackles.', 'latency delay crackle pops'],
    ['restart-engine', 'Restart sound engine', 'Use this if the sound stops or crackles.', 'no sound silent crackle fix'],
    ['engine-fallback', 'If the fast engine can’t start', 'Use the in-app engine instead.', 'fallback no sound'],
  ],
  instruments: [
    ['guitar-status', 'Your guitar', 'Is the guitar heard? Restart or try again.', 'cable not working no sound bass'],
    ['guitar-or-bass', 'Guitar or bass', 'What you’re playing.', 'instrument four strings'],
    ['input', 'Guitar input', 'Your Rocksmith cable or audio interface.', 'cable interface microphone jack'],
    ['input-level', 'Calibration', 'Strum hard to set the input level.', 'input level gain volume too quiet loud calibrate'],
    ['room', 'Room', 'A little space around your amp.', 'reverb ambience echo'],
    ['smart-pick', 'Switch to what you pick up', 'Start playing piano, drums or guitar and the song is on that one.', 'automatic instrument change follow smart midi keyboard kit'],
    ['amps-on', 'Real amps', 'Recordings of real amps in your tones.', 'nam captures tone amp'],
    ['tone3000', 'TONE3000', 'Connect for free real amps.', 'account key sign in captures nam', true],
    ['my-amps', 'Your real amps', 'The captures you have, and more to get.', 'nam captures download add', true],
    ['piano-keyboard', 'Piano keyboard', 'The keyboard plugged in by USB.', 'midi piano connect'],
    ['piano-sound', 'Piano sound', 'Who makes the sound when you play your piano.', 'midi organ grand volume'],
    ['microphone', 'Microphone for singing', 'For Sing along.', 'mic voice vocals karaoke'],
    ['autotune', 'Auto-tune and voice changer', 'Your singing voice, tuned or changed.', 'autotune pitch voice mic funny'],
    ['drum-kit', 'Drum kit', 'Set up your kit.', 'drums midi pads cymbals sensitivity'],
  ],
  songs: [
    ['folders', 'Folders', 'Where Stagehand looks for your songs.', 'library add folder dlc psarc import files', true],
    ['hear-on-click', 'Hear a song when you click it', 'A short clip plays when you click a song.', 'preview clip'],
    ['autoplay', 'Start playing when a song opens', 'Or load it paused.', 'autoplay auto play'],
    ['song-end', 'When a song ends', 'Stop, or play the next one.', 'next song repeat playlist'],
    ['split-auto', 'Split songs automatically', 'Start separating a song’s instruments when you open it.', 'stems separate auto'],
    ['wait-stems', 'Wait for the stems', 'A song starts once its instruments are split.', 'stems separate'],
    ['switch-stems', 'Switch to stems when ready', 'Play through the stem mixer as soon as it can.', 'stems mixer'],
    ['cleaner-singer', 'Cleaner singer', 'Split once more with a model made for voices.', 'vocals karaoke sing stems'],
    ['rename', 'Rename files', 'Name your song files from their details.', 'organize organise file names tidy'],
    ['duplicates', 'Find duplicate songs', 'Songs you have more than once.', 'copies doubles tidy'],
  ],
  highway: [
    ['highway-style', 'Style', 'The look of the note highway.', 'highway theme classic neon skin', true],
    ['graphics-quality', 'Graphics quality', 'How much the graphics card does.', 'performance fps slow stutter low high ultra'],
    ['strings', 'Which string is on top', 'Low E or high e at the top.', 'string order flip upside down tab'],
    ['lyrics', 'Lyrics', 'The words of the song, while you play.', 'words karaoke text'],
    ['lyrics-look', 'How lyrics look', 'Colours, lettering, size and place, with a live preview.', 'lyrics karaoke words font colour color gradient glow line'],
    ['chord-names', 'Chord names', 'The name of each chord as it comes.', 'chords'],
    ['hits', 'Hits', 'How much light a note you hit makes.', 'hit feedback sparks burst effects'],
    ['fire', 'Fire on a streak', 'Flames when you hit many notes in a row.', 'flames effects'],
    ['words-timing', 'Words timing', 'If the words are early or late on your speakers or TV.', 'lyrics sooner later delay sync'],
    ['highway-background', 'Background', 'The venue or picture behind the highway.', 'venue stage room wallpaper', true],
    ['fine-tune', 'Fine-tune the style', 'Brightness and effects.', 'brightness dark light effects calm', true],
    ['fps-cap', 'Frame rate cap', 'A cooler, quieter PC.', 'fps performance fan hot'],
    ['show-fps', 'Show frame rate', 'A small counter in the corner.', 'fps counter performance'],
  ],
  look: [
    ['theme', 'Theme', 'The colours of the whole app.', 'appearance colors dark light skin', true],
    ['fresh-art', 'Fresh artwork on menu visits', 'Shuffle illustrations.', 'pictures art'],
    ['less-decoration', 'Less decoration', 'Hide illustrations and textures.', 'clean plain art pictures'],
    ['rotate-venues', 'A different room for the next song', 'Shuffle venues between songs.', 'venue background random'],
    ['calm', 'Calmer interface', 'Stop decorative motion.', 'animation movement motion'],
    ['pick-look', 'Pick your look', 'Tuner, singing and song list looks.', 'tuner list tiles grid singing', true],
    ['artwork', 'Artwork', 'Pin or change the illustration.', 'picture art pin', true],
    ['this-screen', 'This screen', 'What Stagehand is on.', 'monitor resolution scale tv', true],
    ['size', 'Size of everything', 'Make the app bigger or smaller.', 'zoom scale text bigger smaller font'],
    ['window', 'Window or full screen', 'Windowed, maximized or full screen.', 'fullscreen window size resize'],
    ['tv-edges', 'TV edges', 'A border for TVs that cut off the edges.', 'safe area overscan cut off border'],
    ['flicker', 'Screen flicker fix', 'If the screen flashes or flickers.', 'flash blink graphics'],
    ['encore', 'Encore', 'How often your guide shows up.', 'mascot character popups guide quiet'],
  ],
  storage: [
    ['space', 'What takes space', 'Sizes, and clearing them.', 'disk storage clear cache delete stems', true],
    ['audio-limit', 'Decoded audio limit', 'How much disk the playable copies may use.', 'cache disk space'],
    ['addons', 'Add-ons', 'Optional downloads: get or delete.', 'extras download install delete', true],
    ['how-saving', 'How saving works', 'Your original is never left broken.', 'edit safe psarc'],
    ['keep-backup', 'Keep a backup before each save', 'Backups of songs you edit.', 'backups safety undo'],
    ['backups-keep', 'Backups to keep', 'How many per song.', 'backups'],
    ['backup-folder', 'Backup folder', 'Where backups are.', 'backups open'],
    ['separation-engine', 'Separation engine', 'What splits songs, and on which processor.', 'stems demucs gpu cpu nvidia install set up graphics card'],
    ['model', 'Splitting model', 'Which instruments a song splits into.', 'stems demucs 6 stem'],
    ['stem-format', 'How stems are stored', 'Lossless or smaller.', 'stems flac opus compress disk space convert'],
    ['quality', 'Splitting quality', 'Higher quality is slower.', 'stems bleed better'],
    ['processor', 'Processor', 'Split on the GPU or the CPU.', 'stems gpu cpu stutter'],
    ['graphics-card', 'Graphics card', 'How hard splitting works the graphics card.', 'stems gpu load games'],
    ['cpu-load', 'CPU load', 'How hard splitting works the CPU.', 'stems hot fan cores slow pc'],
  ],
  quest: [
    ['quest-app', 'The Stagehand app for your Quest', 'Put it on your headset.', 'vr meta quest install usb', true],
    ['quest-companion', 'Quest companion', 'Play from a Meta Quest headset.', 'vr meta quest headset app code background browser'],
  ],
  about: [
    ['version', 'Version', 'Which Stagehand this is.', 'about noisewater', true],
    ['updates', 'Updates', 'Look for a newer version.', 'upgrade new version check'],
    ['decoder', 'Audio decoder', 'What reads song audio.', 'vgmstream'],
    ['credits', 'Credits', 'Who made what, and how long it took.', 'licences thanks names roll credits'],
    ['log', 'Troubleshooting', 'The log of recent errors.', 'log error problem bug show log'],
    ['getting-started', 'Getting started', 'Three lights and you’re on.', 'help guide how to new tutorial sound check highway'],
    ['app-tour', 'App tour', 'Six stops, about a minute.', 'help tour walk through encore stamps front page'],
  ],
};

export const SETTINGS = Object.entries(ROWS).flatMap(([page, rows]) =>
  rows.map(([id, label, say, words, big]) => ({ id, page, pageName: NAMES[page], label, say, words, big: !!big }))
);

/** Where an address leads: a new page, an old page name or one setting's id. */
export function resolve(tab, focus = null) {
  if (tab === 'display' && focus === 'highway') return { page: 'highway', at: null };
  if (NAMES[tab] && !focus) return { page: tab, at: null };
  if (NAMES[tab]) return { page: tab, at: focus };
  if (ADDRESS[tab]) return { page: ADDRESS[tab][0], at: focus || ADDRESS[tab][1] };
  const one = SETTINGS.find((s) => s.id === tab);
  return one ? { page: one.page, at: one.id } : { page: PAGES[0][0], at: null };
}

/** The settings that match what was typed: every word must be in it somewhere. Names first. */
export function find(query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const rank = (s) => {
    const label = s.label.toLowerCase();
    const all = `${label} ${s.say} ${s.words} ${s.pageName}`.toLowerCase();
    if (!words.every((w) => all.includes(w))) return 0;
    return words.every((w) => label.includes(w)) ? 2 : 1;
  };
  return SETTINGS.map((s) => [rank(s), s])
    .filter(([r]) => r)
    .sort((a, b) => b[0] - a[0])
    .map(([, s]) => s);
}

/** Marks an element as the row for a setting (or a part of a page). */
export function mark(el, id) {
  if (el) el.dataset.set = id;
  return el;
}

/** Opens Settings at this setting, with a short highlight. */
export function openSetting(id) {
  return import('./dialogs.js').then((m) => m.settings(id));
}
