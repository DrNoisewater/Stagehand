'use strict';
/**
 * Lays out what goes into the Quest app: `node quest/stage.js` → quest/build/ (host.json and www/). The same files the
 * headset's browser gets from the computer (src/main/services/companion.js), at the same addresses.
 */
const fs = require('fs');
const path = require('path');
const { codeFiles, vrCode, SHELL } = require('../src/main/services/vrcode');

const root = path.join(__dirname, '..');
const dirs = { staticDir: path.join(root, 'src', 'companion'), rendererDir: path.join(root, 'src', 'renderer') };

async function stage(to = path.join(__dirname, 'build')) {
  const www = path.join(to, 'www');
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(path.join(__dirname, 'www'), www, { recursive: true });
  const code = await vrCode(dirs);
  for (const [at] of await codeFiles(dirs)) {
    const file = path.join(www, ...at.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, code.text(at));
  }
  fs.writeFileSync(path.join(www, 'built.json'), JSON.stringify({ hash: code.hash, files: code.files, app: require('../package.json').version, shell: SHELL }));
  fs.cpSync(path.join(__dirname, 'fonts'), path.join(www, 'fonts'), { recursive: true });
  fs.cpSync(path.join(dirs.rendererDir, 'sounds', 'grand'), path.join(www, 'sounds', 'grand'), { recursive: true });
  fs.cpSync(path.join(dirs.rendererDir, 'sounds', 'funny'), path.join(www, 'sounds', 'funny'), { recursive: true });
  const venues = path.join(dirs.rendererDir, 'venues');
  fs.mkdirSync(path.join(www, 'venues'));
  for (const f of fs.readdirSync(venues)) if (/\.jpg$/.test(f) && !/-thumb/.test(f)) fs.copyFileSync(path.join(venues, f), path.join(www, 'venues', f));
  const host = JSON.parse(fs.readFileSync(path.join(__dirname, 'host.json'), 'utf8'));
  host.app.version = require('../package.json').version;
  for (const k of ['icon', 'splash']) host.app[k] = path.join(root, 'build', 'icon.png');
  host.web.dist = www;
  fs.writeFileSync(path.join(to, 'host.json'), JSON.stringify(host, null, 2));
  return { to, www, hash: code.hash };
}

if (require.main === module) stage(process.argv[2]).then(({ to, hash }) => console.log(`Laid out in ${to} (code ${hash})`));
module.exports = { stage };
