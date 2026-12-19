// Runs the app on this computer for testing:  node tools/serve.mjs [folder]
// It answers as GitHub too, with a pretend account, so saving can be tried without a real one.
// Connect with repository "demo/mahalati-data" and key "good-key".

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MockGitHub } from './mock-github.mjs';

const root = fileURLToPath(new URL(`../${process.argv[2] ?? 'app'}/`, import.meta.url));
const port = Number(process.env.PORT ?? 5180);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.json': 'application/json' };

const hub = new MockGitHub();
hub.createRepo('demo/mahalati-data', { empty: true });

const body = async (req) => { const parts = []; for await (const part of req) parts.push(part); return Buffer.concat(parts).toString(); };

createServer(async (req, res) => {
  const { pathname, search } = new URL(req.url, `http://localhost:${port}`);
  if (pathname === '/test/write') { // lets a test act as the seller's panel or another device
    hub.write('demo/mahalati-data', JSON.parse(await body(req)));
    return res.end('ok');
  }
  if (pathname === '/test/files') return res.end(JSON.stringify(hub.files('demo/mahalati-data')));
  if (pathname.startsWith('/repos/')) {
    const answer = await hub.fetch(`http://localhost:${port}${pathname}${search}`, { method: req.method, headers: req.headers, body: (await body(req)) || undefined });
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    return res.end(Buffer.from(await answer.arrayBuffer()));
  }
  const name = pathname.endsWith('/') ? `${pathname}index.html` : decodeURIComponent(pathname);
  const file = path.join(root, name);
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  try {
    let content = await readFile(file);
    if (name === '/js/config.js') {
      content = content.toString().replace("'https://api.github.com'", 'location.origin')
        .replace(/return \{ owner, repo: .*\};/, "return { owner: 'demo', repo: 'mahalati-data' };");
    }
    res.writeHead(200, { 'content-type': `${types[path.extname(name)] ?? 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-store' });
    return res.end(content);
  } catch {
    res.writeHead(404);
    return res.end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
