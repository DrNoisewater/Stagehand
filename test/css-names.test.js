// 4.0.8: "empty" is the name of the page-wide "nothing here yet" message (app.css: it fills
// the whole page). An empty key on Tones used it too and covered the whole window like one
// big button. Only that message may use it; anything else that is empty is "vacant".
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'src', 'renderer', 'js');
const bad = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
    // h('tag.something.empty…'), `….empty'` added to another class, classList.add('empty')
    if (/\.empty['`$]/.test(line) && !/h\(['`]div\.empty['`]/.test(line)) bad.push(`${f}:${i + 1}: ${line.trim().slice(0, 100)}`);
    if (/classList\.(add|toggle)\(['"]empty['"]/.test(line)) bad.push(`${f}:${i + 1}: ${line.trim().slice(0, 100)}`);
  });
}
if (bad.length) {
  console.error('FAIL these use the page-wide "empty" style (it covers the whole page):\n' + bad.join('\n'));
  process.exit(1);
}
console.log('ok   only the page-wide message is called "empty"');

// 4.62.1: a rule on the page's <body> (or <html>) that asks "does it hold something that isn't hidden?" makes the browser
// work out the whole page's look again whenever anything is added anywhere: the song stuttered at the list. A mark on
// <body> says it instead (js/showing.js).
const css = path.join(__dirname, '..', 'src', 'renderer', 'css');
const slow = [];
for (const f of fs.readdirSync(css).filter((x) => x.endsWith('.css'))) {
  fs.readFileSync(path.join(css, f), 'utf8').split('\n').forEach((line, i) => {
    if (/(^|[\s,}])(body|html|:root)[^\s,{]*:has\([^{]*:not\(/.test(line.replace(/\/\*.*?\*\//g, ''))) slow.push(`${f}:${i + 1}: ${line.trim().slice(0, 100)}`);
  });
}
if (slow.length) {
  console.error('FAIL these make every small change restyle the whole page (use a mark on <body>, js/showing.js):\n' + slow.join('\n'));
  process.exit(1);
}
console.log('ok   no rule restyles the whole page for every small change');
