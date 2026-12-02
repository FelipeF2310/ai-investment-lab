import http from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PREVIEW_PORT || 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('PREVIEW_PORT must be an integer from 1024 to 65535.');
}

const mime = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
function allowed(relative) {
  return relative === 'design/wireframe.html' ||
    /^data\/(demo|example-reviews)\/[a-z0-9-]+\.json$/.test(relative) ||
    /^core\/[a-z0-9-]+\.mjs$/.test(relative) ||
    relative === 'config/demo-policy-v1.json' ||
    /^contracts\/(evidence_packet|review)\.schema\.json$/.test(relative);
}

const server = http.createServer(async (req, res) => {
  const headers = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { ...headers, Allow: 'GET, HEAD' }); res.end('Read-only local preview.'); return;
  }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
  catch { res.writeHead(400, headers); res.end('Invalid path.'); return; }
  const relative = pathname === '/' ? 'design/wireframe.html' : pathname.replace(/^\/+/, '');
  if (!allowed(relative)) { res.writeHead(404, headers); res.end('Not available in this preview.'); return; }
  try {
    const target = await realpath(path.resolve(root, relative));
    const rootReal = await realpath(root);
    if (!target.startsWith(rootReal + path.sep)) throw new Error('Outside preview root.');
    const bytes = await readFile(target);
    res.writeHead(200, { ...headers, 'Content-Type': mime[path.extname(target)] || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch {
    res.writeHead(404, headers); res.end('Preview asset not found.');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Open http://127.0.0.1:${port} — synthetic, scripted wireframe only.`);
  console.log('No model calls. Evaluation files and private labels are not served. Press Ctrl+C to stop.');
});
server.on('error', error => { console.error(`Preview could not start: ${error.message}`); process.exitCode = 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
