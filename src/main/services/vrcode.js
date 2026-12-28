'use strict';
/**
 * The headset's own files (4.64): the list of what the Quest app runs, laid out by the address each is asked for. The
 * app has a copy inside; when this computer's is newer it takes that one instead (companion.js), so the app itself
 * hardly ever has to be installed again. quest/stage.js puts the same list into the app when it's built.
 */
const fsp = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

// The app's shell is everything that doesn't come over Wi-Fi: quest/www, host.json, build.sh, the fonts, sounds and
// pictures packed in. SHELL: the shell this Stagehand's app is built with (stamped into it by quest/stage.js); raise it
// when one of those changes. NEEDS_SHELL: the oldest shell that still does everything: only below it does Settings ask
// for the cable again. Apps from before the stamp count as 1.
const SHELL = 1;
const NEEDS_SHELL = 1;

const short = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);
const NOT = new Set(['app.js', 'headaudio-worklet.js']); // (only the page in the browser uses these)

/** → [[address, file]…] of every script the app runs. */
async function codeFiles({ staticDir, rendererDir }) {
  const own = (await fsp.readdir(staticDir)).filter((f) => f.endsWith('.js') && !NOT.has(f)).sort();
  return [
    ...own.map((f) => [`/${f}`, path.join(staticDir, f)]),
    ['/three/three.module.min.js', path.join(rendererDir, 'vendor', 'three', 'three.module.min.js')],
    ['/renderer/js/searchmatch.js', path.join(rendererDir, 'js', 'searchmatch.js')],
    ['/renderer/js/drumsound.js', path.join(rendererDir, 'js', 'drumsound.js')], // the drum kit's sounds
    ['/renderer/js/drumlevels.js', path.join(rendererDir, 'js', 'drumlevels.js')], // (which the sounds use)
    ...['pianovoices', 'pianogrand', 'pianofunny'].map((f) => [`/sound/${f}.js`, path.join(rendererDir, 'js', `${f}.js`)]),
  ];
}

/** → { hash (of all of it), files: { address: its own hash }, text(address) } */
async function vrCode(dirs) {
  const text = new Map();
  const files = {};
  for (const [at, file] of await codeFiles(dirs)) {
    // (one kind of line ending, so the same code is the same on Windows and here)
    const t = (await fsp.readFile(file, 'utf8')).replace(/\r\n/g, '\n');
    text.set(at, t);
    files[at] = short(t);
  }
  return { hash: short(JSON.stringify(files)), files, text: (at) => text.get(at) };
}

module.exports = { codeFiles, vrCode, SHELL, NEEDS_SHELL };
