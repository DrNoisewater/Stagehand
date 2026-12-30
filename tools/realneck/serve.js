// The app's own files in a browser, for the scripts here: /@s/ is this folder, everything else the app.
const http = require('http'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..', '..', 'src', 'renderer'), S = __dirname;
const T = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.avif': 'image/avif', '.json': 'application/json' };
module.exports = (port) => new Promise((ok) => {
  const s = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]), p = u.startsWith('/@s/') ? path.join(S, u.slice(4)) : path.join(R, u);
    fs.readFile(p, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(e ? '' : d); });
  }).listen(port, () => ok(s));
});
