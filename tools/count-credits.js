/**
 * The three big numbers in the credits: hours in the studio, lines of code, versions.
 * Run by hand before a release:
 *
 *   node tools/count-credits.js             works them out and rewrites the NUMBERS line in creditsbook.js
 *   node tools/count-credits.js --show      only prints them
 *   node tools/count-credits.js --history <folder of a full copy of the repo>   when this one is shallow
 *
 * Lines: every line (blank ones too) of the code files git tracks here: js mjs cjs css html c h py
 * ps1 bat sh glsl. Left out: other people's code (vendor/, miniz, roformer, drumsep/net.py, the fluid
 * page), files a tool writes, and data.
 * Versions: every different "version" package.json has had.
 * Hours: an estimate from commit times. Commits less than two hours apart are one sitting, and half
 * an hour is added for the work before each sitting's first commit.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BOOK = path.join(ROOT, 'src', 'renderer', 'js', 'creditsbook.js');
const CODE = /\.(js|mjs|cjs|css|html|c|h|py|ps1|bat|sh|glsl)$/i;
const NOT_OURS = /(^|\/)(vendor|miniz|roformer)\/|^engine\/drumsep\/net\.py$|^src\/renderer\/fluid\/fluid\.html$/;
// written by a tool (tools/*), not by hand
const GENERATED = new Set(['src/companion/lyricfonts.js', 'src/renderer/js/gear-photos.js', 'src/renderer/js/ways-default.js', 'src/renderer/js/identity-art.js', 'src/renderer/js/ocarina-hands.js']);
const SITTING = 2 * 3600;
const BEFORE = 30 * 60;

const args = process.argv.slice(2);
const at = args.indexOf('--history');
const history = at >= 0 ? path.resolve(args[at + 1] || '.') : ROOT;
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });

function stop(why) {
  console.error(why);
  process.exit(1);
}
if (git(history, 'rev-parse', '--is-shallow-repository').trim() === 'true')
  stop('This copy has only part of the history, so the hours and versions would be wrong. Nothing written.\nRun "git fetch --unshallow" first, or point --history at a full copy.');

const lines = git(ROOT, 'ls-files', '-z')
  .split('\0')
  .filter((f) => CODE.test(f) && !NOT_OURS.test(f) && !GENERATED.has(f) && fs.existsSync(path.join(ROOT, f)))
  .reduce((n, f) => n + (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/\n/g) || []).length, 0);

const times = git(history, 'log', '--all', '--format=%at').split('\n').filter(Boolean).map(Number).sort((a, b) => a - b);
let seconds = 0;
times.forEach((t, i) => {
  const gap = i ? t - times[i - 1] : Infinity;
  seconds += gap < SITTING ? gap : BEFORE;
});
const hours = Math.round(seconds / 3600 / 10) * 10; // "about": to the nearest ten

const found = git(history, 'log', '--all', '-p', '--unified=0', '--format=', '--', 'package.json').matchAll(/^\+\s*"version":\s*"([^"]+)"/gm);
const all = new Set([...found].map((m) => m[1]));
const now = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
all.add(now);
const versions = all.size;
const upTo = now.split('.').slice(0, 2).join('.');

const line = `export const NUMBERS = { hours: ${hours}, lines: ${lines}, versions: ${versions}, upTo: '${upTo}' };`;
console.log(line);
console.log(`(${times.length} commits)`);
if (!args.includes('--show')) {
  const book = fs.readFileSync(BOOK, 'utf8');
  const next = book.replace(/^export const NUMBERS = .*$/m, line);
  if (!/^export const NUMBERS = /m.test(book)) stop('Couldn’t find the NUMBERS line in creditsbook.js.');
  fs.writeFileSync(BOOK, next);
  console.log('Written to src/renderer/js/creditsbook.js');
}
