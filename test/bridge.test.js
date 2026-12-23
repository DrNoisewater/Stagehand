'use strict';
/**
 * Answers from the main process come in an envelope ({ __sh, ok, value }): js/api.js opens it. A page that keeps
 * window.stagehand itself gets the envelope instead of the answer (4.61–4.62.1: the Piano page never showed a piece).
 *   node test/bridge.test.js
 */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'src', 'renderer', 'js');
const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.m?js$/.test(f));
const bad = files.filter((f) => path.basename(f) !== 'api.js' && /=\s*window\.stagehand\s*[;,\n]/.test(fs.readFileSync(path.join(dir, f), 'utf8')));
if (!files.length || bad.length) {
  console.error(`FAIL these pages skip js/api.js: ${bad.join(', ') || '(no pages found)'}`);
  process.exit(1);
}
console.log(`ok   ${files.length} pages, all of them ask through js/api.js`);
