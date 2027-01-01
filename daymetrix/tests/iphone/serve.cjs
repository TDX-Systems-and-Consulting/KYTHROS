// Serves the real Jaxed screens with a made-up account (Sam) held in the page. No sign-in, no network, no real data.
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]), port = +process.argv[3];
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
http.createServer((q, s) => {
  let f = new URL(q.url, 'http://x').pathname; const js = (b) => { s.writeHead(200, { 'content-type': 'text/javascript' }); s.end(b); };
  if (f === '/__/firebase/init.js') return js(''); if (f.startsWith('/__/firebase/')) return js(f.includes('app-compat') ? fs.readFileSync(path.join(__dirname, 'fake.js')) : '');
  if (f === '/jaxed/onelogin.js') return js("window.OneLogin={make:({ui})=>({start(){setTimeout(()=>ui.enter({uid:'t',email:'sam@example.com',displayName:'Sam Porter'}),900)},signOut(){}})}");
  if (f.endsWith('/')) f += 'index.html'; f = path.join(root, path.normalize(f));
  if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': type[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); s.end(fs.readFileSync(f));
}).listen(port, '127.0.0.1');
