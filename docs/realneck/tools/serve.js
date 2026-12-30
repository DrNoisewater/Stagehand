const http = require('http'), fs = require('fs'), path = require('path');
const R = '/home/user/Stagehand/src/renderer', S = __dirname;
const T = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.avif': 'image/avif', '.hdr': 'application/octet-stream', '.bin':'application/octet-stream','.json':'application/json' };
module.exports = (port) => new Promise((ok) => { const s = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]);
  p = p.startsWith('/neckart/') ? path.join(S, 'art', p.slice(9)) : p === '/js/neckview-filmed.js' ? path.join(S, 'js/neckview-filmed.js') : p === '/js/neckview-next.js' ? path.join(S, 'js/neckview-next.js') : p.startsWith('/@s/') ? path.join(S, p.slice(4)) : path.join(R, p);
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(d); });
}).listen(port, () => ok(s)); });
