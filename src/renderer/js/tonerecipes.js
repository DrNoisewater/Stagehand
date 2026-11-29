/**
 * Create tone's building blocks (4.1.9), with no page code so tests can run them:
 * the amps, the starting sounds, the cabinets, the pedals you can add, and the
 * tone a set of choices makes.
 *
 * The starting sounds were set by ear-shaped measurements: each one was rendered
 * through the sound engine (test/tonerecipes.test.mjs plays a riff, a lead line
 * and a chord through it) and checked for how hard it drives, how scooped or
 * pushed the mids are, and how bright it is.
 *
 * User: "I was not able to get anything anywhere near a more metal sound, like
 * the Cyanide distortion… Harvester of Sorrow… Metallica, Avenged Sevenfold,
 * Mötley Crüe, Poison lead sounds… Are we missing a pedal component?"
 */
import { gearInfo } from './gearspec.js';

export const G = (slot, key, knobs = {}, order = 0) => ({ slot, key, knobs, order });

/** Every real amp, with the Rocksmith amp it plays as and a matching modelled cabinet. */
export const AMPS = {
  guitar: [
    { pack: 'deluxe', key: 'Amp_TW22', cab: 'Cab_TW112C_57_Cone', name: 'Fender Deluxe Reverb', what: 'Sparkling clean' },
    { pack: 'tweed', key: 'Amp_GibsonGA79', cab: 'Cab_TW112C_57_Cone', name: 'Fender Tweed Deluxe', what: 'Warm, breaks up early' },
    { pack: 'ac30', key: 'Amp_AT120', cab: 'Cab_AT1121C_57_Cone', name: 'Vox AC30', what: 'Jangly, chimey' },
    { pack: 'jtm45', key: 'Amp_MarshallJTM45', cab: 'Cab_Marshall1960a_57_Cone', name: 'Marshall JTM45', what: 'Bluesy, round' },
    { pack: 'plexi', key: 'Amp_MarshallPlexi', cab: 'Cab_Marshall1960AX_57_Cone', name: 'Marshall Plexi', what: 'Classic rock' },
    { pack: 'jcm800', key: 'Amp_MarshallJCM800', cab: 'Cab_Marshall1960AX_57_Cone', name: 'Marshall JCM800', what: 'Hard rock, 80s, punk' },
    { pack: 'jvm', key: 'Amp_MarshallJVM410H', cab: 'Cab_Marshall1960AX_57_Cone', name: 'Marshall JVM410H', what: 'Modern rock' },
    { pack: 'rockerverb', key: 'Amp_OrangeAD50', cab: 'Cab_OrangePPC412_57_Cone', name: 'Orange Rockerverb', what: 'Thick, stoner, grunge' },
    { pack: '5150', key: 'Amp_HG180', cab: 'Cab_HG212C_57_Cone', name: 'Peavey 5150', what: 'High gain, modern metal, lead' },
    { pack: 'rectifier', key: 'Amp_CA100', cab: 'Cab_CA412C_57_Cone', name: 'Mesa Dual Rectifier', what: 'Tight, heavy, thrash' },
  ],
  bass: [
    { pack: 'svt', key: 'Bass_Amp_BT600B', cab: 'Bass_Cab_AT810BC_57_Cone', name: 'Ampeg SVT', what: 'The classic: round, deep' },
    { pack: 'eden', key: 'Bass_Amp_EdenWT800', cab: 'Bass_Cab_EdenD410XST_57_Cone', name: 'Eden WT', what: 'Clear, punchy, modern' },
    { pack: 'ad200', key: 'Bass_Amp_OrangeAD200B', cab: 'Bass_Cab_OrangeOBC810_57_Cone', name: 'Orange AD200', what: 'Growl, rock' },
    { pack: 'gk800', key: 'Bass_Amp_CH600B', cab: 'Bass_Cab_CH410BC_57_Cone', name: 'Gallien-Krueger 800RB', what: 'Bright, slap, funk' },
  ],
};

/**
 * The pedals you can add. knobs: [the pedal's own knob, what it's called here].
 * where: 'pre' = between guitar and amp, 'post' = after the amp (the effects loop).
 */
// 4.20: The Lab's pedals work for guitar and bass alike (start: each pedal's own defaults)
const WACKY = [
  { key: 'Pedal_Quack', name: 'Quack', what: 'An envelope filter with a duck’s attitude', where: 'pre', group: 'wacky', knobs: [['Beak', 'Beak'], ['Sens', 'Sens'], ['Low/Band/High', 'Low/Band/High'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Croak', name: 'Croak', what: 'Frog-throat pulses', where: 'pre', group: 'wacky', knobs: [['Throat', 'Throat'], ['Hop', 'Hop'], ['Depth', 'Depth'], ['Low/High', 'Low/High'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Gobble', name: 'Gobble', what: 'A talking filter that gobbles', where: 'pre', group: 'wacky', knobs: [['Vowel', 'Vowel'], ['Sens', 'Sens'], ['Rate', 'Rate'], ['Auto/Hold', 'Auto/Hold'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Slug', name: 'Slug', what: 'Slow swells with no pick attack', where: 'pre', group: 'wacky', knobs: [['Rise', 'Rise'], ['Tail', 'Tail'], ['Sens', 'Sens'], ['Single/Flow', 'Single/Flow'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Blorp', name: 'Blorp', what: 'Alien vowels on a touch pad', where: 'pre', group: 'wacky', knobs: [['Mouth X', 'Mouth X'], ['Mouth Y', 'Mouth Y'], ['Orbit', 'Orbit'], ['Wobble', 'Wobble'], ['Talk/Auto', 'Talk/Auto'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Boing', name: 'Boing', what: 'Spring-loaded pitch jumps', where: 'pre', group: 'wacky', knobs: [['Interval', 'Interval'], ['Rise', 'Rise'], ['Fall', 'Fall'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Caterwaul', name: 'Caterwaul', what: 'A meow on every note, with purr and hiss', where: 'pre', group: 'wacky', knobs: [['Meow', 'Meow'], ['Purr', 'Purr'], ['Hiss', 'Hiss'], ['Tail', 'Tail'], ['Up/Down', 'Up/Down'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Gremlin', name: 'Gremlin', what: 'A synth fuzz from your notes', where: 'pre', group: 'wacky', knobs: [['Bite', 'Bite'], ['Glide', 'Glide'], ['Sub', 'Sub'], ['Root', 'Root'], ['Fifth', 'Fifth'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Invader', name: 'Invader', what: 'A space synth that follows you', where: 'pre', group: 'wacky', knobs: [['Voice', 'Voice'], ['Filter', 'Filter'], ['Speed', 'Speed'], ['Sync', 'Sync'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Confetti', name: 'Confetti', what: 'Echoes that climb or fall in pitch', where: 'post', group: 'wacky', knobs: [['Pitch', 'Pitch'], ['Echo', 'Echo'], ['Chaos', 'Chaos'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Blender', name: 'Blender', what: 'Chopped, reversed, scattered slices', where: 'pre', group: 'wacky', knobs: [['Mode', 'Mode'], ['Size', 'Size'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Fossil', name: 'Fossil', what: 'Freezes a chord into a drone', where: 'pre', group: 'wacky', knobs: [['Fade', 'Fade'], ['Level', 'Level'], ['Hold/Latch', 'Hold/Latch'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Charmer', name: 'Charmer', what: 'Sitar-like buzz with drone strings', where: 'pre', group: 'wacky', knobs: [['Key', 'Key'], ['Buzz', 'Buzz'], ['Drone', 'Drone'], ['Min/Maj', 'Min/Maj'], ['Shift', 'Shift'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Haunt', name: 'Haunt', what: 'An organ-like blend through a spinning speaker', where: 'pre', group: 'wacky', knobs: [['Low', 'Low'], ['Mid', 'Mid'], ['High', 'High'], ['Spin', 'Spin'], ['Slow/Fast', 'Slow/Fast'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  // 4.20: the thirty that followed
  { key: 'Pedal_Annwn', name: 'Annwn', what: 'A cloud of grains from what you just played', where: 'pre', group: 'wacky', knobs: [['Texture', 'Texture'], ['Veil X', 'Veil X'], ['Veil Y', 'Veil Y'], ['Return', 'Return'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Apoptosis', name: 'Apoptosis', what: 'A drone that dies away band by band', where: 'pre', group: 'wacky', knobs: [['Body', 'Body'], ['Bone', 'Bone'], ['Dust', 'Dust'], ['Air', 'Air'], ['Lifespan', 'Lifespan'], ['Fall/Bloom', 'Fall/Bloom'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Bifrost', name: 'Bifrost', what: 'An icy shimmer over a dark sky', where: 'post', group: 'wacky', knobs: [['Realm', 'Realm'], ['Frost', 'Frost'], ['Rift', 'Rift'], ['Midgard/Helheim', 'Midgard/Helheim'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_BluePrince', name: 'Blue Prince', what: 'Reverb rooms you walk between', where: 'post', group: 'wacky', knobs: [['Depth', 'Depth'], ['Room', 'Room'], ['Steps', 'Steps'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Claude', name: 'Claude', what: 'Learns a phrase’s rise and fall and plays you through it', where: 'pre', group: 'wacky', knobs: [['Context', 'Context'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_DejaVu', name: 'Deja Vu', what: 'Catches a few beats and glitches them on a loop', where: 'post', group: 'wacky', knobs: [['Loop', 'Loop'], ['Real/Sim', 'Real/Sim'], ['Fracture', 'Fracture'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Duat', name: 'Duat', what: 'Four layers of deep, dark reverb', where: 'post', group: 'wacky', knobs: [['Balance', 'Balance'], ['Gate I', 'Gate I'], ['Gate II', 'Gate II'], ['Gate III', 'Gate III'], ['Gate IV', 'Gate IV'], ['Passage', 'Passage'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_EventHorizon', name: 'Event Horizon', what: 'Echoes that stretch and fall in pitch', where: 'post', group: 'wacky', knobs: [['Time', 'Time'], ['Redshift', 'Redshift'], ['Gravity X', 'Gravity X'], ['Gravity Y', 'Gravity Y'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Fenrir', name: 'Fenrir', what: 'A biting fuzz that howls', where: 'pre', group: 'wacky', knobs: [['Bite', 'Bite'], ['Growl', 'Growl'], ['Howl', 'Howl'], ['Restrain', 'Restrain'], ['Bind', 'Bind'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Inanna', name: 'Inanna', what: 'Seven bands you take away from the top', where: 'post', group: 'wacky', knobs: [['I', 'I'], ['II', 'II'], ['III', 'III'], ['IV', 'IV'], ['V', 'V'], ['VI', 'VI'], ['VII', 'VII'], ['Descent', 'Descent'], ['Echo', 'Echo'], ['Echoes', 'Echoes'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Janus', name: 'Janus', what: 'Backwards echoes and forward echoes', where: 'post', group: 'wacky', knobs: [['Reverse', 'Reverse'], ['Age', 'Age'], ['Fade', 'Fade'], ['Delay', 'Delay'], ['Repeats', 'Repeats'], ['Crossing', 'Crossing'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Kitsune', name: 'Kitsune', what: 'Nine voices a moment behind you', where: 'post', group: 'wacky', knobs: [['Tail 1', 'Tail 1'], ['Tail 2', 'Tail 2'], ['Tail 3', 'Tail 3'], ['Tail 4', 'Tail 4'], ['Tail 5', 'Tail 5'], ['Tail 6', 'Tail 6'], ['Tail 7', 'Tail 7'], ['Tail 8', 'Tail 8'], ['Tail 9', 'Tail 9'], ['Mask', 'Mask'], ['Drift', 'Drift'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Kukulkan', name: 'Kukulkan', what: 'A six-step pitch climb on the beat', where: 'pre', group: 'wacky', knobs: [['Step 1', 'Step 1'], ['Step 2', 'Step 2'], ['Step 3', 'Step 3'], ['Step 4', 'Step 4'], ['Step 5', 'Step 5'], ['Step 6', 'Step 6'], ['Wind', 'Wind'], ['Rate', 'Rate'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Long', name: 'Long', what: 'A singing filter with a second voice', where: 'pre', group: 'wacky', knobs: [['Breath', 'Breath'], ['Wind', 'Wind'], ['Rain', 'Rain'], ['Thunder', 'Thunder'], ['Cloud', 'Cloud'], ['Pearl', 'Pearl'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Maui', name: 'Maui', what: 'Slows your playing down like a tape', where: 'pre', group: 'wacky', knobs: [['Sun', 'Sun'], ['Tide', 'Tide'], ['Horizon', 'Horizon'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Mimic', name: 'Mimic', what: 'Copies a phrase’s rhythm and colour onto you', where: 'pre', group: 'wacky', knobs: [['Inherit', 'Inherit'], ['Rhythm/Tone/Both', 'Rhythm/Tone/Both'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Molt', name: 'Molt', what: 'Notes shed thinner, out-of-tune copies', where: 'post', group: 'wacky', knobs: [['Age', 'Age'], ['Shed', 'Shed'], ['Decay', 'Decay'], ['Up/Down', 'Up/Down'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Nataraja', name: 'Nataraja', what: 'An eight-step rhythm gate', where: 'pre', group: 'wacky', knobs: [['Step 1', 'Step 1'], ['Step 2', 'Step 2'], ['Step 3', 'Step 3'], ['Step 4', 'Step 4'], ['Step 5', 'Step 5'], ['Step 6', 'Step 6'], ['Step 7', 'Step 7'], ['Step 8', 'Step 8'], ['Tempo', 'Tempo'], ['Create', 'Create'], ['Hold', 'Hold'], ['Change', 'Change'], ['Rest', 'Rest'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Nothing', name: 'Nothing', what: 'Does absolutely nothing', where: 'pre', group: 'wacky', knobs: [], start: {} },
  { key: 'Pedal_Olympus', name: 'Olympus', what: 'An octave fuzz storm with echo and reverb', where: 'pre', group: 'wacky', knobs: [['Thunder', 'Thunder'], ['Sky', 'Sky'], ['Storm', 'Storm'], ['Echo', 'Echo'], ['Cloud', 'Cloud'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Ouroboros', name: 'Ouroboros', what: 'An echo that eats its own tail', where: 'post', group: 'wacky', knobs: [['Digest', 'Digest'], ['Acid', 'Acid'], ['Memory', 'Memory'], ['Shed/Devour', 'Shed/Devour'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Parasite', name: 'Parasite', what: 'A synth that grows on held notes', where: 'pre', group: 'wacky', knobs: [['Host', 'Host'], ['Creature', 'Creature'], ['Hunger', 'Hunger'], ['Voice', 'Voice'], ['Tame/Feral', 'Tame/Feral'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Reliquary', name: 'Cathedral', what: 'A cathedral with a choir', where: 'post', group: 'wacky', knobs: [['Choir', 'Choir'], ['Incense', 'Incense'], ['Dust', 'Dust'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Seance', name: 'Seance', what: 'Your last phrase answers back from far away', where: 'post', group: 'wacky', knobs: [['Memory', 'Memory'], ['Distance', 'Distance'], ['Decay', 'Decay'], ['Reverse', 'Reverse'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Severed', name: 'Severed', what: 'Two sounds you swap between', where: 'pre', group: 'wacky', knobs: [['Memory', 'Memory'], ['State', 'State'], ['Innie/Outie', 'Innie/Outie'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Shango', name: 'Shango', what: 'Call and answer', where: 'post', group: 'wacky', knobs: [['Fire', 'Fire'], ['Tone', 'Tone'], ['Length', 'Length'], ['Delay', 'Delay'], ['Pitch', 'Pitch'], ['Repeats', 'Repeats'], ['Balance', 'Balance'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Tezcatl', name: 'Tezcatl', what: 'A smoking mirror that bends every note', where: 'post', group: 'wacky', knobs: [['Smoke', 'Smoke'], ['Shadow', 'Shadow'], ['Ash', 'Ash'], ['Mirror X', 'Mirror X'], ['Mirror Y', 'Mirror Y'], ['Motion', 'Motion'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Veles', name: 'Veles', what: 'Four drawbar voices that wander', where: 'pre', group: 'wacky', knobs: [['Root', 'Root'], ['Earth', 'Earth'], ['Dream', 'Dream'], ['Night', 'Night'], ['Wander', 'Wander'], ['Motion', 'Motion'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_WhoAreYou', name: 'Who Are You', what: 'Woozy vowels and drifting pitch', where: 'pre', group: 'wacky', knobs: [['Size', 'Size'], ['Smoke', 'Smoke'], ['Wonder', 'Wonder'], ['Grow/Shrink', 'Grow/Shrink'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Wukong', name: 'Wukong', what: 'Clones of you in other voices', where: 'pre', group: 'wacky', knobs: [['Ruyi', 'Ruyi'], ['Clone 1', 'Clone 1'], ['Clone 2', 'Clone 2'], ['Clone 3', 'Clone 3'], ['Clone 4', 'Clone 4'], ['Clone 5', 'Clone 5'], ['Defiance', 'Defiance'], ['Cloud', 'Cloud'], ['Mode', 'Mode'], ['Trim', 'Trim']], start: {} },
  // 4.21: the ten that filled the gaps
  { key: 'Pedal_Anansi', name: 'Anansi', what: 'An arpeggio spun from your notes, on the beat', where: 'pre', group: 'wacky', knobs: [['Rate', 'Rate'], ['Gate', 'Gate'], ['Mix', 'Mix'], ['Pattern', 'Pattern'], ['Step 1', 'Step 1'], ['Step 2', 'Step 2'], ['Step 3', 'Step 3'], ['Step 4', 'Step 4'], ['Step 5', 'Step 5'], ['Step 6', 'Step 6'], ['Step 7', 'Step 7'], ['Step 8', 'Step 8'], ['Octaves', 'Octaves'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Glitchcraft', name: 'Glitchcraft', what: 'Crunchy old video-game sound', where: 'pre', group: 'wacky', knobs: [['Bits', 'Bits'], ['Rate', 'Rate'], ['Grit', 'Grit'], ['Mix', 'Mix'], ['Crumble/Shatter', 'Crumble/Shatter'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Hermes', name: 'Hermes', what: 'Your playing through an old radio', where: 'pre', group: 'wacky', knobs: [['Dial', 'Dial'], ['Static', 'Static'], ['Drift', 'Drift'], ['Mix', 'Mix'], ['Band', 'Band'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Icarus', name: 'Icarus', what: 'A jet flanger or swirling phaser', where: 'pre', group: 'wacky', knobs: [['Rate', 'Rate'], ['Depth', 'Depth'], ['Feedback', 'Feedback'], ['Manual', 'Manual'], ['Phase/Flange', 'Phase/Flange'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Mothball', name: 'Mothball', what: 'A worn-out tape and an old record', where: 'pre', group: 'wacky', knobs: [['Wow', 'Wow'], ['Flutter', 'Flutter'], ['Age', 'Age'], ['Crackle', 'Crackle'], ['Dropout', 'Dropout'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Phoenix', name: 'Phoenix', what: 'Reverb that swells up into each note', where: 'post', group: 'wacky', knobs: [['Rise', 'Rise'], ['Size', 'Size'], ['Bloom', 'Bloom'], ['Tone', 'Tone'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Raijin', name: 'Raijin', what: 'Drums set off by your picking', where: 'pre', group: 'wacky', knobs: [['Kick', 'Kick'], ['Snare', 'Snare'], ['Clap', 'Clap'], ['Sense', 'Sense'], ['Tone', 'Tone'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Saturn', name: 'Saturn', what: 'A ring modulator: clangs, bells and robots', where: 'pre', group: 'wacky', knobs: [['Orbit', 'Orbit'], ['Wobble', 'Wobble'], ['Tilt', 'Tilt'], ['Mix', 'Mix'], ['Low/High', 'Low/High'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Selene', name: 'Selene', what: 'Your sound pumping to the beat', where: 'pre', group: 'wacky', knobs: [['Depth', 'Depth'], ['Shape', 'Shape'], ['Swing', 'Swing'], ['Rate', 'Rate'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Sustaint', name: 'Reliquary', what: 'Endless sustain that blooms into feedback', where: 'pre', group: 'wacky', knobs: [['Grace', 'Grace'], ['Bloom', 'Bloom'], ['Halo', 'Halo'], ['Vigil', 'Vigil'], ['Faith/Miracle', 'Faith/Miracle'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  // 4.36: a talk box, a rhythm chopper, feedback on demand and a spinning speaker
  { key: 'Pedal_Mouthpiece', name: 'Mouthpiece', what: 'A talk box: your microphone makes the guitar talk', where: 'pre', group: 'wacky', knobs: [['Volume', 'Volume'], ['Tone', 'Tone'], ['Gain', 'Gain'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_ChopShop', name: 'Chop Shop', what: 'Chops your playing in time with the song', where: 'post', group: 'wacky', knobs: [['Pattern', 'Pattern'], ['Rate', 'Rate'], ['Depth', 'Depth'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Howlback', name: 'Howlback', what: 'Held notes bloom into amp feedback', where: 'pre', group: 'wacky', knobs: [['Gain', 'Gain'], ['Onset', 'Onset'], ['Harmonic', 'Harmonic'], ['Trim', 'Trim']], start: {} },
  { key: 'Pedal_Carousel', name: 'Carousel', what: 'A spinning speaker cabinet, slow or fast', where: 'post', group: 'wacky', knobs: [['Rise', 'Rise'], ['Balance', 'Balance'], ['Slow/Fast', 'Slow/Fast'], ['Mix', 'Mix'], ['Trim', 'Trim']], start: {} },
];

export const PEDALS = {
  guitar: [
    { key: 'Util_LoopSwitch', name: 'Loop switcher', what: 'Two loops, one footswitch: build two sounds on one board and jump between them.', where: 'pre', group: 'util', knobs: [], start: {} },
    { key: 'Util_Junction', name: 'Junction', what: 'Three paths side by side: put pedals on A, B or C and blend them.', where: 'pre', group: 'util', knobs: [['A Level', 'A Level'], ['B Level', 'B Level'], ['C Level', 'C Level'], ['Dry', 'Dry']], start: {} },
    { key: 'Pedal_SuperDrive', name: 'Tube drive', what: 'Pushes the mids and tightens a big amp. The metal secret.', where: 'pre', group: 'drive', knobs: [['Gain', 'Drive'], ['Tone', 'Tone']], start: { Gain: 10, Tone: 60 } },
    { key: 'Pedal_LineDrive', name: 'Clean boost', what: 'Hits the amp harder without changing its sound', where: 'pre', group: 'drive', knobs: [['Gain', 'Boost'], ['Tone', 'Tone']], start: { Gain: 40, Tone: 50 } },
    { key: 'Pedal_MarshallGuvnorPlus', name: 'British drive', what: 'A Marshall in a box', where: 'pre', group: 'drive', knobs: [['Gain', 'Gain'], ['Bass', 'Bass'], ['Mid', 'Mid'], ['Treble', 'Treble']], start: { Gain: 45, Bass: 50, Mid: 60, Treble: 55 } },
    { key: 'Pedal_MetalDistortion', name: 'Metal distortion', what: 'Tight, scooped, saturated', where: 'pre', group: 'drive', knobs: [['Gain', 'Gain'], ['Tone', 'Tone']], start: { Gain: 60, Tone: 60 } },
    { key: 'Pedal_VintageDistortion', name: 'Vintage distortion', what: 'Raw and gritty, like a RAT', where: 'pre', group: 'drive', knobs: [['Gain', 'Gain'], ['Tone', 'Tone']], start: { Gain: 55, Tone: 55 } },
    { key: 'Pedal_ShredZone', name: 'Shred distortion', what: 'Huge gain with its own EQ', where: 'pre', group: 'drive', knobs: [['Gain', 'Gain'], ['Bass', 'Bass'], ['Mid', 'Mid'], ['Treble', 'Treble']], start: { Gain: 60, Bass: 0, Mid: 2, Treble: 0 } },
    { key: 'Pedal_BuzzOne', name: 'Fuzz', what: 'Thick and woolly, like a Big Muff', where: 'pre', group: 'drive', knobs: [['Gain', 'Fuzz'], ['Tone', 'Tone']], start: { Gain: 70, Tone: 40 } },
    { key: 'Pedal_FuzzWasHe', name: 'Vintage fuzz', what: 'Sixties fuzz, cleans up with your volume knob', where: 'pre', group: 'drive', knobs: [['Gain', 'Fuzz'], ['Tone', 'Tone']], start: { Gain: 70, Tone: 50 } },
    { key: 'Pedal_NoiseGate', name: 'Noise gate pedal', what: 'Cuts hiss hard below a set level (for tight chugs)', where: 'pre', group: 'dynamics', knobs: [['Threshold', 'Threshold'], ['Rate', 'Release']], start: { Threshold: -62, Rate: 85 } },
    { key: 'Pedal_Compression', name: 'Compressor', what: 'Evens out your picking, more sustain', where: 'pre', group: 'dynamics', knobs: [['Compression', 'Squeeze'], ['Attack', 'Attack']], start: { Compression: 50, Attack: 30 } },
    { key: 'Pedal_USWah', name: 'Auto wah', what: 'The wah opens as you pick harder', where: 'pre', group: 'filter', knobs: [['Sensitivity', 'Sensitivity'], ['Speed', 'Speed']], start: { 'Auto-Mode': 1, Sensitivity: 70, Speed: 85 } },
    { key: 'Pedal_EQ5', name: 'Graphic EQ', what: 'Scoop or push the mids (after the amp, like Metallica)', where: 'post', group: 'filter', knobs: [['63hz', 'Low'], ['250hz', 'Low mid'], ['750hz', 'Mid'], ['2.2khz', 'High mid'], ['5.7khz', 'High']], start: { '63hz': 0, '250hz': 0, '750hz': 0, '2.2khz': 0, '5.7khz': 0 } },
    { key: 'Pedal_Chorus20', name: 'Chorus', what: 'Shimmer and width', where: 'post', group: 'mod', knobs: [['Rate', 'Speed'], ['Depth', 'Depth'], ['Mix', 'Mix']], start: { Rate: 0.8, Depth: 35, Mix: 30 } },
    { key: 'Pedal_ClassicFlanger', name: 'Flanger', what: 'The jet-plane swoosh', where: 'post', group: 'mod', knobs: [['Rate', 'Speed'], ['Depth', 'Depth'], ['Mix', 'Mix']], start: { Rate: 20, Depth: 50, Mix: 45 } },
    { key: 'Pedal_Phaser', name: 'Phaser', what: 'A slow, swirling sweep', where: 'pre', group: 'mod', knobs: [['Rate', 'Speed']], start: { Rate: 25 } },
    { key: 'Pedal_Tremolo', name: 'Tremolo', what: 'The volume pulses', where: 'post', group: 'mod', knobs: [['Speed', 'Speed'], ['Mix', 'Depth']], start: { Speed: 60, Mix: 50 } },
    { key: 'Pedal_AnalogueDelay', name: 'Echo', what: 'Warm repeats, for leads', where: 'post', group: 'time', knobs: [['Time', 'Time'], ['Feedback', 'Repeats'], ['Mix', 'Mix']], start: { Time: 380, Feedback: 25, Mix: 22 } },
    { key: 'Pedal_SpringReverb', name: 'Spring reverb', what: 'The drip of an old amp', where: 'post', group: 'time', knobs: [['Time', 'Time'], ['Mix', 'Mix']], start: { Time: 50, Depth: 50, Mix: 30 } },
    ...WACKY,
  ],
  bass: [
    { key: 'Util_LoopSwitch', name: 'Loop switcher', what: 'Two loops, one footswitch: build two sounds on one board and jump between them.', where: 'pre', group: 'util', knobs: [], start: {} },
    { key: 'Util_Junction', name: 'Junction', what: 'Three paths side by side: put pedals on A, B or C and blend them.', where: 'pre', group: 'util', knobs: [['A Level', 'A Level'], ['B Level', 'B Level'], ['C Level', 'C Level'], ['Dry', 'Dry']], start: {} },
    { key: 'Bass_Pedal_BassOverdrive', name: 'Bass drive', what: 'Grit, blended with your clean low end', where: 'pre', group: 'drive', knobs: [['Gain', 'Drive'], ['Tone', 'Tone'], ['Blend', 'Blend']], start: { Gain: 35, Tone: 45, Blend: 45, Filter: 75 } },
    { key: 'Bass_Pedal_BassDistortion', name: 'Bass distortion', what: 'Heavy and aggressive', where: 'pre', group: 'drive', knobs: [['Gain', 'Gain'], ['Tone', 'Tone']], start: { Gain: 55, Tone: 35, Filter: 50 } },
    { key: 'Bass_Pedal_BassFuzz', name: 'Bass fuzz', what: 'Fat, buzzing fuzz', where: 'pre', group: 'drive', knobs: [['Gain', 'Fuzz'], ['Tone', 'Tone']], start: { Gain: 60, Tone: 25, Filter: 75 } },
    { key: 'Bass_Pedal_MBComp', name: 'Compressor', what: 'Every note the same level', where: 'pre', group: 'dynamics', knobs: [['Compression', 'Squeeze']], start: { Compression: 40, 'Recovery Speed': 40, 'Transition Band': 600 } },
    { key: 'Bass_Pedal_BassAutoFilter', name: 'Envelope filter', what: 'Funky, quacking notes', where: 'pre', group: 'filter', knobs: [['Sensitivity', 'Sensitivity'], ['Mix', 'Mix']], start: { Sensitivity: 80, Mix: 45 } },
    { key: 'Bass_Pedal_BassSubOctave', name: 'Sub octave', what: 'A second note an octave below', where: 'pre', group: 'filter', knobs: [['Mix', 'Mix'], ['Tone', 'Tone']], start: { Mix: 50, Tone: 80 } },
    { key: 'Bass_Pedal_BassChorus', name: 'Bass chorus', what: 'Wide and shimmering', where: 'post', group: 'mod', knobs: [['Rate', 'Speed'], ['Mix', 'Mix'], ['Depth', 'Depth']], start: { Rate: 1, Mix: 50, Depth: 50 } },
    ...WACKY,
  ],
};

export const pedalFor = (kind, key) => (PEDALS[kind] || []).find((p) => p.key === key) || PEDALS.guitar.find((p) => p.key === key) || PEDALS.bass.find((p) => p.key === key) || null;

/** A pedal as it sits on your board: its knobs at their starting points. */
export function newPedal(kind, key, overrides = {}) {
  const p = pedalFor(kind, key);
  if (!p) return null;
  return { key, where: p.where, knobs: { ...p.start, ...overrides } };
}

const P = (key, knobs) => ({ key, knobs });

/**
 * Starting sounds: an amp, where the knobs sit (0–1), the pedals in order, and reverb.
 * pre: pedals before the amp, post: after it (the effects loop).
 */
export const STYLES = {
  guitar: [
    { id: 'clean', name: 'Clean', what: 'Pop, funk, soul, arpeggios', amp: 'deluxe', gain: 0.3, bass: 0.45, mid: 0.55, treble: 0.62, pre: [], post: [P('Pedal_Chorus20', { Rate: 0.8, Depth: 35, Mix: 30 })], reverb: 0.35 },
    { id: 'jangle', name: 'Jangly', what: 'Indie, Britpop, strummed chords', amp: 'ac30', gain: 0.35, bass: 0.45, mid: 0.55, treble: 0.6, pre: [], post: [], reverb: 0.3 },
    { id: 'blues', name: 'Blues', what: 'Just breaking up when you dig in', amp: 'jtm45', gain: 0.55, bass: 0.5, mid: 0.6, treble: 0.55, pre: [], post: [], reverb: 0.25 },
    { id: 'classic', name: 'Classic rock', what: 'AC/DC, Zeppelin, Hendrix', amp: 'plexi', gain: 0.65, bass: 0.5, mid: 0.6, treble: 0.55, pre: [], post: [], reverb: 0.15 },
    { id: 'hard', name: 'Hard rock', what: 'Guns N’ Roses, Def Leppard, punk', amp: 'jcm800', gain: 0.75, bass: 0.5, mid: 0.6, treble: 0.6, pre: [P('Pedal_SuperDrive', { Gain: 12, Tone: 58 })], post: [], reverb: 0.1 },
    { id: 'modernrock', name: 'Modern rock', what: 'Foo Fighters, Muse, alt rock', amp: 'jvm', gain: 0.7, bass: 0.55, mid: 0.55, treble: 0.58, pre: [], post: [], reverb: 0.12 },
    { id: 'grunge', name: 'Grunge & stoner', what: 'Nirvana, Black Sabbath, fuzz', amp: 'rockerverb', gain: 0.5, bass: 0.6, mid: 0.55, treble: 0.5, pre: [P('Pedal_BuzzOne', { Gain: 70, Tone: 40 })], post: [], reverb: 0.1 },
    {
      id: 'thrash',
      name: 'Thrash / 80s Metallica',
      what: 'Master of Puppets, Harvester of Sorrow: scooped and tight',
      amp: 'rectifier',
      gain: 0.9,
      bass: 0.6,
      mid: 0.4,
      treble: 0.62,
      pre: [P('Pedal_SuperDrive', { Gain: 5, Tone: 62 })],
      post: [P('Pedal_EQ5', { '63hz': 2, '250hz': 0, '750hz': -7, '2.2khz': 1, '5.7khz': 0 })],
      reverb: 0.06,
    },
    {
      id: 'modernmetal',
      name: 'Modern metal',
      what: 'Avenged Sevenfold, Trivium, Pantera: tight and punchy',
      amp: '5150',
      gain: 0.85,
      bass: 0.55,
      mid: 0.55,
      treble: 0.6,
      pre: [P('Pedal_SuperDrive', { Gain: 1, Tone: 65 })],
      post: [P('Pedal_EQ5', { '63hz': 0, '250hz': -2, '750hz': -2, '2.2khz': 2, '5.7khz': 0 })],
      reverb: 0.06,
    },
    {
      id: 'hairlead',
      name: '80s hair-metal lead',
      what: 'Mötley Crüe, Poison, Def Leppard solos: singing, with echo',
      amp: 'jcm800',
      gain: 0.9,
      bass: 0.5,
      mid: 0.72,
      treble: 0.6,
      pre: [P('Pedal_SuperDrive', { Gain: 35, Tone: 70 })],
      post: [P('Pedal_Chorus20', { Rate: 0.6, Depth: 25, Mix: 20 }), P('Pedal_AnalogueDelay', { Time: 420, Feedback: 28, Mix: 24 })],
      reverb: 0.35,
    },
    {
      id: 'shred',
      name: 'Shred lead',
      what: 'Synyster Gates, Kirk Hammett solos: fast, smooth, long sustain',
      amp: '5150',
      gain: 0.92,
      bass: 0.5,
      mid: 0.68,
      treble: 0.56,
      pre: [P('Pedal_SuperDrive', { Gain: 20, Tone: 55 })],
      post: [P('Pedal_AnalogueDelay', { Time: 450, Feedback: 30, Mix: 22 })],
      reverb: 0.3,
    },
    { id: 'metal', name: 'Heavy metal', what: 'Slipknot, Metallica’s Black Album: big and heavy', amp: 'rectifier', gain: 0.8, bass: 0.6, mid: 0.5, treble: 0.6, pre: [P('Pedal_SuperDrive', { Gain: 8, Tone: 60 })], post: [], reverb: 0.05 },
    { id: 'lead', name: 'Rock lead', what: 'Solos: long sustain, a little echo', amp: '5150', gain: 0.8, bass: 0.5, mid: 0.62, treble: 0.55, pre: [], post: [P('Pedal_AnalogueDelay', { Time: 380, Feedback: 25, Mix: 22 })], reverb: 0.3 },
  ],
  bass: [
    { id: 'round', name: 'Round & clean', what: 'Motown, pop, anything', amp: 'svt', gain: 0.2, bass: 0.6, mid: 0.5, treble: 0.45, pre: [], post: [], reverb: 0 },
    { id: 'punch', name: 'Punchy', what: 'Clear notes that cut through', amp: 'eden', gain: 0.35, bass: 0.55, mid: 0.6, treble: 0.55, pre: [P('Bass_Pedal_MBComp', { Compression: 35 })], post: [], reverb: 0 },
    { id: 'growl', name: 'Growl', what: 'Rock, punk, a bit of dirt', amp: 'ad200', gain: 0.5, bass: 0.6, mid: 0.6, treble: 0.5, pre: [P('Bass_Pedal_BassOverdrive', { Gain: 35, Tone: 45, Blend: 45 })], post: [], reverb: 0 },
    { id: 'metalbass', name: 'Metal bass', what: 'Cliff Burton, modern metal: distorted, still deep', amp: 'svt', gain: 0.45, bass: 0.6, mid: 0.55, treble: 0.6, pre: [P('Bass_Pedal_BassOverdrive', { Gain: 70, Tone: 55, Blend: 55 })], post: [], reverb: 0 },
    { id: 'slap', name: 'Bright & slap', what: 'Funk, slap, metal bass', amp: 'gk800', gain: 0.3, bass: 0.55, mid: 0.45, treble: 0.65, pre: [], post: [], reverb: 0 },
  ],
};

/** Stagehand's cabinet files (data/cabs/manifest.json), by kind. 'auto' = matched to the amp. */
export const CABS = {
  guitar: [
    ['auto', 'Matched to the amp', 'Stagehand picks the cabinet that amp usually plays through'],
    ['1x12_open', '1×12 open-back', 'Airy and open: cleans, blues'],
    ['2x12_closed', '2×12 closed-back', 'Focused: jangle, crunch'],
    ['4x12_slant', '4×12 slant', 'Big and bright: classic rock'],
    ['4x12_straight', '4×12 straight', 'Deep and tight: hard rock, metal'],
  ],
  bass: [
    ['auto', 'Matched to the amp', 'Stagehand picks the cabinet that amp usually plays through'],
    ['bass-810', 'Ampeg SVT 8×10', 'Huge and deep'],
    ['bass-410', 'EBS 4×10', 'Punchy and clear'],
    ['bass-115', 'Ampeg B15 1×15', 'Warm, old-school thump'],
    ['bass-215', 'Sunn 2×15', 'Big, loose and loud'],
    ['bass-orange', 'Orange 8×10', 'Grind and growl'],
  ],
};

/** Knob spec ([name, key, min, max, def]) on an amp for gain / bass / mid / treble. */
export function ampKnob(key, what) {
  const k = (gearInfo(key) && gearInfo(key).k) || [];
  if (what === 'gain') return k.find(([n]) => /gain|pre ?amp|loudness|^vol|volume/i.test(n)) || null;
  const re = { bass: /^bass$/i, mid: /^mid(dle)?$/i, treble: /^treble$/i }[what];
  return k.find(([n]) => re.test(n)) || null;
}
const at = (spec, t) => (spec ? Math.round((spec[2] + (spec[3] - spec[2]) * t) * 10) / 10 : null);

/** A pedal's knob spec ([name, key, min, max, def]) by the knob's name. */
export function pedalKnob(key, name) {
  const k = (gearInfo(key) && gearInfo(key).k) || [];
  return k.find(([n]) => n.toLowerCase() === String(name).toLowerCase()) || null;
}

export function styleOf(kind, id) {
  return STYLES[kind].find((s) => s.id === id) || STYLES[kind][0];
}

/** The choices for a starting sound: the amp's knobs, and its pedals in order on the board. */
export function fromStyle(kind, s) {
  const board = [...(s.pre || []).map((p) => newPedal(kind, p.key, p.knobs)), ...(s.post || []).map((p) => newPedal(kind, p.key, p.knobs))].filter(Boolean);
  return { style: s.id, amp: s.amp, gain: s.gain, bass: s.bass, mid: s.mid, treble: s.treble, board, reverb: s.reverb };
}

export function freshChoices(kind, slot = null) {
  return { kind, ...fromStyle(kind, STYLES[kind][0]), cab: 'auto', ir: null, name: '', slot };
}

/**
 * The tone the choices make (what you hear, and what gets saved). W.board holds the
 * pedals in signal order; each has where: 'pre' (before the amp) or 'post' (after it).
 */
export function buildTone(W) {
  const amp = AMPS[W.kind].find((a) => a.pack === W.amp) || AMPS[W.kind][0];
  const knobs = {};
  for (const what of ['gain', 'bass', 'mid', 'treble']) {
    const spec = ampKnob(amp.key, what);
    if (spec) knobs[spec[1]] = at(spec, W[what]);
  }
  const gear = [];
  let o = 0;
  const board = (W.board || []).filter((p) => p && p.key);
  // 4.35: with a Loop switcher on the board, each piece may sit in loop A or B (loopswitch.js)
  const loops = board.some((p) => p.key === 'Util_LoopSwitch');
  const lp0 = (v) => (loops && (v === 'A' || v === 'B') ? { loop: v } : {});
  // 4.36: with a Junction on the board, a pedal may sit on its path A, B or C (junction.js)
  const paths = board.some((p) => p.key === 'Util_Junction');
  const lp = (v, path) => ({ ...lp0(v), ...(paths && ['A', 'B', 'C'].includes(path) ? { path } : {}) });
  for (const p of board) if (p.where !== 'post') gear.push({ ...G('pre', p.key, { ...p.knobs }, o++), ...(p.off ? { bypass: true } : {}), ...lp(p.loop, p.path) });
  gear.push({ ...G('amp', amp.key, knobs, o++), ...lp(W.ampLoop) });
  gear.push({ ...G('cab', amp.cab, {}, o++), ...lp(W.cabLoop) });
  for (const p of board) if (p.where === 'post') gear.push({ ...G('post', p.key, { ...p.knobs }, o++), ...(p.off ? { bypass: true } : {}), ...lp(p.loop, p.path) });
  if (W.reverb > 0.02) gear.push(G('rack', 'Rack_StudioPlate', { Decay: 45, Diffusion: 80, Mix: Math.round(5 + W.reverb * 55), Tone: 55 }, o++));
  return {
    name: W.name || 'My tone',
    kind: W.kind,
    gear,
    cabId: W.cab && W.cab !== 'auto' ? W.cab : null,
    ir: W.ir || null,
    autoCab: true,
    capture: null,
  };
}

/** Moves board[i] one step left (-1) or right (+1); crossing the amp moves it between before and after the amp. */
export function movePedal(board, i, dir) {
  const b = board.map((p) => ({ ...p }));
  const p = b[i];
  if (!p) return b;
  // the chain as you see it: pre pedals, the amp, post pedals
  const pre = b.filter((x) => x.where !== 'post'), post = b.filter((x) => x.where === 'post');
  const chain = [...pre, 'AMP', ...post];
  const j = chain.indexOf(p);
  const k = j + dir;
  if (k < 0 || k >= chain.length) return b;
  [chain[j], chain[k]] = [chain[k], chain[j]];
  const amp = chain.indexOf('AMP');
  return chain.filter((x) => x !== 'AMP').map((x, n) => ({ ...x, where: n < amp ? 'pre' : 'post' }));
}
