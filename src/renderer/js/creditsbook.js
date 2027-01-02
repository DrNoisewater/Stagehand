/**
 * The credits, as data only (credits.js draws them). The numbers are worked out and rewritten by
 * tools/count-credits.js before a release. A new model, sound, picture or font gets its line here.
 */
export const NUMBERS = { hours: 220, lines: 209425, versions: 132, upTo: '4.75' };

/** The front: four groups, [who, what for, licence]. */
export const FRONT = [
  ['The ears', [
    ['Xavier Riley', 'hears your riffs', 'MIT'],
    ['Basic Pitch, Spotify', 'hears the notes', 'Apache 2.0'],
    ['GuitarSet: Xi, Bittner, Pauwels, Ye, Bello', 'where hands go on the neck', 'CC BY 4.0'],
  ]],
  ['The sound', [
    ['Demucs, Meta AI', 'splits songs into stems', 'MIT'],
    ['vgmstream', 'opens the songs', 'ISC'],
    ['NeuralAmpModelerCore, Steven Atkinson', 'plays the real amps', 'MIT'],
    ['TONE3000 and its makers', 'the amp recordings', 'theirs'],
  ]],
  ['The players', [
    ['Guitar-TECHS: Pedroza, Abreu, Corey, Roman, Taheri', 'the demo guitar', 'CC BY 4.0'],
    ['Karoryfer Samples', 'the demo bass', 'CC0'],
    ['Salamander Grand, Alexander Holm', 'the piano', 'CC BY 3.0'],
    ['Freesound', 'cats, ducks, a sproing', 'CC0, CC BY'],
  ]],
  ['The art and the books', [
    ['MusicBrainz', 'artists and albums', 'CC0'],
    ['Cover Art Archive', 'the covers', ''],
    ['PDMX and the MuseScore community', 'the sheet music', 'CC BY 4.0'],
    ['Eleven 3D makers', 'the guitars on your rig', 'CC BY 4.0'],
    ['Archivo, Omnibus-Type', 'every word you’re reading', 'OFL'],
  ]],
];

const CC_BY4 = ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'];
const CC_BY3 = ['CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/'];
const CC0 = ['CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'];
const CC_NCSA = ['CC BY-NC-SA 4.0', 'https://creativecommons.org/licenses/by-nc-sa/4.0/'];
const MIT = ['MIT', 'https://opensource.org/license/mit'];
const APACHE = ['Apache 2.0', 'https://www.apache.org/licenses/LICENSE-2.0'];
const OFL = ['SIL OFL 1.1', 'https://openfontlicense.org'];
const ISC = ['ISC', 'https://opensource.org/license/isc-license-txt'];
const NONE = ['No licence stated', ''];

// one entry: what it is called, what it does here, [licence, its address], where it is from, what else must be said
const e = (name, what, licence, url = '', note = '') => ({ name, what, licence: licence[0], licenceUrl: licence[1], url, note });
const sketchfab = (id) => `https://sketchfab.com/3d-models/${id}`;
const guitar = (title, by, id) => e(`“${title}” by ${by}`, '3D model of a guitar or bass on your rig board', CC_BY4, sketchfab(id), 'Changed: lit, straightened, put on a stand and photographed.');
const FS = (title, by, id, licence = CC0) => e(`“${title}” by ${by}`, 'Funny piano sound, from Freesound by way of FSD50K', licence, `https://freesound.org/s/${id}/`, 'Changed: cut to one sound, cleaned, levelled.');

/** Every name and licence. */
export const FULL = [
  ['Hearing you', [
    e('High Resolution Guitar Transcription, Xavier Riley (with Edwards and Dixon)', 'Hears the notes in your riffs', MIT, 'https://huggingface.co/xavriley/midi-transcription-models', '© Xavier Riley. Changed: only the note-start half, stored smaller. The network’s design is from “High-resolution Piano Transcription”, Kong and others, 2020.'),
    e('Basic Pitch, Spotify', 'Hears the notes', APACHE, 'https://github.com/spotify/basic-pitch', '© 2022 Spotify AB. Includes work from librosa (ISC), mir_eval (MIT), NumPy (BSD), pretty-midi (MIT), resampy (ISC), SciPy (BSD) and TensorFlow (Apache 2.0).'),
    e('GuitarSet: Qingyang Xi, Rachel Bittner, Johan Pauwels, Xuzhou Ye and Juan Bello', 'Where players put their hands on the neck', CC_BY4, 'https://zenodo.org/records/3371780', 'Changed: counted into a table.'),
    e('RMVPE', 'Reads the singer’s notes (fetched when you add it)', MIT, 'https://huggingface.co/lj1995/VoiceConversionWebUI'),
    e('ONNX Runtime Web, Microsoft', 'Runs the listening models', MIT, 'https://github.com/microsoft/onnxruntime', '© Microsoft Corporation.'),
    e('MDB Drums (Southall, Wu, Lerch, Hockman)', 'Taught the drum listener', CC_NCSA, 'https://github.com/CarlSouthall/MDBDrums'),
    e('STAR Drums (Weber, Uhle, Müller, Lang)', 'Taught the drum listener', ['BSD 3-Clause', 'https://opensource.org/license/bsd-3-clause'], 'https://zenodo.org/records/15690078'),
    e('Expanded Groove MIDI Dataset, Google Magenta', 'Taught the drum listener', CC_BY4, 'https://magenta.tensorflow.org/datasets/e-gmd'),
  ]],
  ['Splitting and playing songs', [
    e('Demucs, Meta AI', 'Splits songs into stems', MIT, 'https://github.com/facebookresearch/demucs'),
    e('Music-Source-Separation-Training, Roman Solovyev (ZFTurbo)', 'Code for the singer and drum splitters', MIT, 'https://github.com/ZFTurbo/Music-Source-Separation-Training', '© 2024 Roman Solovyev. Builds on lucidrains’ BS-RoFormer. Changed: trimmed.'),
    e('rotary-embedding-torch, lucidrains', 'Part of the singer splitter', MIT, 'https://github.com/lucidrains/rotary-embedding-torch'),
    e('BS-RoFormer singer model by viperx, as published by UVR', 'Separates the singer (fetched when needed)', NONE, 'https://github.com/TRvlvr/model_repo'),
    e('DrumSep MDX23C by aufr33 and jarredou', 'Splits the drum kit (fetched when needed)', CC_NCSA, 'https://huggingface.co/Politrees/UVR_resources'),
    e('PyTorch', 'Runs the splitters (installed when needed)', ['BSD 3-Clause', 'https://opensource.org/license/bsd-3-clause'], 'https://pytorch.org'),
    e('uv, Astral', 'Installs the splitting engine', ['MIT or Apache 2.0', 'https://github.com/astral-sh/uv'], 'https://github.com/astral-sh/uv'),
    e('vgmstream', 'Opens the songs’ audio (fetched when needed)', ISC, 'https://github.com/vgmstream/vgmstream'),
    e('NeuralAmpModelerCore, Steven Atkinson', 'Plays the real amps', MIT, 'https://github.com/sdatkinson/NeuralAmpModelerCore', '© 2023 Steven Atkinson. Changed: ported to plain C.'),
    e('TONE3000 and the people who share captures there', 'Real amp recordings, downloaded when you ask', ['Each maker’s own', ''], 'https://www.tone3000.com', 'Each capture shows its maker and licence in Stagehand.'),
    e('“650 Assorted Cabinet Impulses” by zoyd, by way of 0xFX', 'Guitar speaker cabinets', ['Public domain', ''], 'https://musical-artifacts.com/artifacts/252'),
    e('Shift Line Bass IR Pack', 'Bass speaker cabinets, fetched from the maker', ['Free for personal use', ''], 'https://shift-line.com/irpackbass'),
  ]],
  ['The players you hear', [
    e('Guitar-TECHS: Hegel Emmanuel Pedroza Villalobos, Termeh Taheri, Wallace Abreu, Ryan Corey and Iran R. Roman', 'The guitar in tone demos and the riff editor', CC_BY4, 'https://zenodo.org/records/14963133', 'Changed: short excerpts and single notes; mono, trimmed, faded and levelled.'),
    e('Black And Blue Basses, Karoryfer Samples', 'The real bass', CC0, 'https://github.com/sfzinstruments/karoryfer.black-and-blue-basses', 'Changed: arranged into grooves, trimmed and levelled.'),
    e('Salamander Grand Piano V3, Alexander Holm', 'The grand piano', CC_BY3, 'https://github.com/sfzinstruments/SalamanderGrandPiano', 'Changed: four strengths, trimmed, faded, levelled and packed smaller.'),
  ]],
  ['The funny piano', [
    FS('20130403_duck.04.wav', 'dobroide', 185134, CC_BY3),
    FS('Diui.wav', 'Kyster', 75515, CC_BY3),
    FS('Cat Wants Food', 'Oneirophile', 120160),
    FS('Mjau2.wav', 'Andreas.Mustola', 338274),
    FS('Cat meowing x5', 'peridactyloptrix', 214759),
    FS('Cat Meowing.mp3', 'thearxx08', 333916),
    FS('cat meow II', 'tuberatanka', 110010),
    FS('262312__steffcaffrey__cat-meow1.mp3', 'spacether', 385892),
    FS('gata1.mp3', 'essgglobal2016', 333779),
    FS('Cat Crying', 'Tony01726', 370160),
    FS('Ladrido.wav', 'DJames619', 389254),
    FS('barking dog 2', 'roman_cgr', 415023),
    FS('DogBarks01.wav', 'nickyg11p', 390805),
    FS('ANIM Dog Barking1_csm01.wav', 'martinimeniscus', 164311),
    FS('MABEL 1.aif', 'Bobby Beck', 32318),
    FS('whimpering and barking.mp3', 'moffet', 72579),
    FS('Animal - Dog, Retriever (Teen)', 'colinpoh', 146343),
    FS('Jazz Barks.mp3', 'aruncbose1', 398724),
    FS('Fart Sound 1.wav', '1UpArcade', 316978),
    FS('Fart 5.wav', 'Adam_N', 324523),
    FS('Minor 3rd.mp3', 'the_bakerloo_files', 120470),
    FS('little parp.wav', 'Walter_Odington', 26793),
    FS('FART.aif', 'Manicciola', 121783),
    FS('Fart18.mp3', 'Reino93', 324637),
    FS('fart,bum,trumpet,poop.wav', 'sorce', 431621),
    FS('FART.wav', 'leosalom', 234284),
    FS('Fart 10.wav', 'Adam_N', 324517),
    FS('Water drop', 'Elfman-Rox', 156907),
    FS('Water_drop_8.wav', 'Adam_N', 166322),
    FS('Water_drop_7.wav', 'Adam_N', 166319),
    FS('Water_drop_4.wav', 'Adam_N', 166318),
    FS('Water_drop_9.wav', 'Adam_N', 166325),
    FS('water drop.wav', 'blukotek', 249324),
    FS('ACWaterDropping.wav', 'theatertech455', 343168),
  ]],
  ['The guitars on your rig', [
    guitar('Guitar_Gibson', 'Radzik', '8cb0c8768aab4208aad79cc992ea4807'),
    guitar('Old electric guitar', 'GreenG', '80989fc28011462f81dc42f00558c295'),
    guitar('Guitar', 'sininyoursoul', 'fbfb1afedd524bde9c6824c6b94ed709'),
    guitar('Guitar , Gibson ES-335 Studio', 'Frank Heuver', '5d5e8d3259bd46a6ae1a63c8d9497727'),
    guitar('Guitar Gretsch', 'alekseyraysh', '602a07ce1db24ed5aa0d833c269cc917'),
    guitar('Gibson Firebird', 'Jerez Felipe', 'd74748f4347840ac9a76d8db438d9ea2'),
    guitar('Elec for Faceband', 'seungmeelee', '85fc0625905c4fd4941dd08cbc37f747'),
    guitar('Electric guitar', 'MeximusMetalis', 'b11676c2a21d4d8081fa800d75dfd149'),
    guitar('BC Rich Warlock', 'pibraclab', '1d52c72ef97c4a3a90a99075bd7904e1'),
    guitar('Black Guitar "Befucci"', 'KonstantinAg', '4044fb4864184c0fa360bf327a84ee4d'),
    guitar('Percussion bass guitar', 'Kanade_Tatibana', 'd1f04fc920b8425a9a78b057b532dd89'),
    guitar('Bass guitar', 'MeximusMetalis', '494141ea32bc4ddea488dffa0f5910c3'),
  ]],
  ['Pictures and shapes', [
    e('MakeHuman', 'The ocarina’s hands: shape and skin colours', CC0, 'https://www.makehumancommunity.org'),
    e('Poly Haven', 'Wood grain and room light for the real guitars', CC0, 'https://polyhaven.com', 'The room light comes by way of @pmndrs/assets.'),
    e('LaMa (big-lama)', 'Repainted the gear pictures behind the sliders', APACHE, 'https://github.com/advimman/lama'),
    e('WebGL Fluid Simulation, Pavel Dobryakov', 'The Fluid background', MIT, 'https://github.com/PavelDoGreat/WebGL-Fluid-Simulation', '© 2017 Pavel Dobryakov.'),
    e('three.js', 'Draws the 3D scenes', MIT, 'https://threejs.org', '© 2010-2024 three.js authors.'),
  ]],
  ['Letters', [
    e('Archivo, Omnibus-Type', 'Every word you’re reading', OFL, 'https://github.com/Omnibus-Type/Archivo', '© 2020 The Archivo Project Authors.'),
    e('Montserrat', 'The opening splash', OFL, 'https://github.com/JulietaUla/Montserrat', '© 2024 The Montserrat.Git Project Authors.'),
    e('Alfa Slab One, JM Solé', 'Lyrics lettering', OFL, '', '© 2016 The Alfa Slab One Project Authors. The headset’s copy is cut down and renamed.'),
    e('Knewave, Tyler Finck', 'Lyrics lettering', OFL, '', '© 2010 Tyler Finck. The headset’s copy is cut down and renamed.'),
    e('Gochi Hand, Juan Pablo del Peral', 'Lyrics lettering', OFL, '', '© 2011 Juan Pablo del Peral. The headset’s copy is cut down and renamed.'),
    e('Liberation Mono', 'Lyrics lettering and the installer', OFL, 'https://github.com/liberationfonts', '© 2010 Google Corporation, © 2012 Red Hat, Inc. The headset’s copy is cut down and renamed.'),
  ]],
  ['Music, charts and song facts', [
    e('PDMX (Long, Novack, Berg-Kirkpatrick and McAuley) and the MuseScore community', 'The sheet music: public-domain and CC0 scores', CC_BY4, 'https://zenodo.org/records/15571083'),
    e('MusicBrainz', 'Artist and album data', CC0, 'https://musicbrainz.org'),
    e('Cover Art Archive', 'Album covers', ['Each cover’s owner', ''], 'https://coverartarchive.org'),
    e('Chorus Encore and its charters', 'Drum charts made by players', ['Each charter’s own', ''], 'https://www.enchor.us'),
    e('Deezer', 'Thirty-second previews to hear a song first', ['Deezer’s and the artists’', ''], 'https://www.deezer.com'),
  ]],
  ['The building', [
    e('Electron', 'The window Stagehand lives in', MIT, 'https://www.electronjs.org'),
    e('miniz', 'Unpacks things in the installer', MIT, 'https://github.com/richgel999/miniz', '© 2013-2014 RAD Game Tools and Valve Software, © 2010-2014 Rich Geldreich and Tenacious Software LLC.'),
    e('webxr-to-native, Srile', 'Runs the Quest app without a browser', MIT, 'https://github.com/Srile/webxr-to-native'),
    e('Rocksmith2014.NET, Tapio Malmberg and others', 'How Rocksmith’s files are laid out, and test songs', MIT, 'https://github.com/iminashi/Rocksmith2014.NET', '© 2020 Tapio Malmberg.'),
    e('rsrtools', 'How Rocksmith saves your game', MIT, 'https://github.com/BuongiornoTexas/rsrtools'),
  ]],
];
