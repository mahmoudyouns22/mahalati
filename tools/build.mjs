// Puts the finished app in dist/:  node tools/build.mjs
// Nothing is compiled. It names the build after its content and tells the service worker what to keep.

import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = path.join(root, 'app');
const dist = path.join(root, 'dist');
rmSync(dist, { recursive: true, force: true });

const files = readdirSync(app, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => path.relative(app, path.join(f.parentPath, f.name)).replaceAll('\\', '/')).filter((name) => name !== 'sw.js').sort();
// Line endings differ between computers, and must not make the same app look like a new version.
const text = /\.(js|mjs|css|html|svg|webmanifest|txt)$/;
// One by one: Node's own folder copy crashes on Windows when the path has Arabic letters.
for (const name of [...files, 'sw.js']) {
  mkdirSync(path.dirname(path.join(dist, name)), { recursive: true });
  copyFileSync(path.join(app, name), path.join(dist, name));
}
const hash = createHash('sha256');
for (const name of [...files, 'sw.js']) {
  const content = readFileSync(path.join(app, name));
  hash.update(name).update(text.test(name) ? content.toString().replaceAll('\r\n', '\n') : content);
}
const build = hash.digest('hex').slice(0, 10);
const later = files.filter((name) => name.startsWith('vendor/maplibre'));
const now = files.filter((name) => !later.includes(name) && !name.endsWith('.txt'));

/** Every script the first screen needs, so the browser asks for all of them at once. */
const needed = new Set();
const follow = (name) => {
  if (needed.has(name)) return;
  needed.add(name);
  for (const [, next] of readFileSync(path.join(app, name), 'utf8').matchAll(/^(?:import|export)\b[^;]*?from\s*'(\.[^']+)'/gm)) follow(path.posix.join(path.posix.dirname(name), next));
};
follow('js/main.js');

/** What a chat shows beside the link: the name, one line about the app, and its icon. Chats need full addresses. */
function card(page) {
  const { homepage } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const [, title] = page.match(/<title>(.*?)<\/title>/);
  const [, about] = page.match(/<meta name="description" content="(.*?)">/);
  const facts = { type: 'website', url: homepage, title, description: about, image: `${homepage}icons/icon-512.png`, 'image:width': 512, 'image:height': 512 };
  return [...Object.entries(facts).map(([name, value]) => `  <meta property="og:${name}" content="${value}">`), '  <meta name="twitter:card" content="summary">'].join('\n');
}

const edit = (name, change) => writeFileSync(path.join(dist, name), change(readFileSync(path.join(dist, name), 'utf8')));
edit('index.html', (page) => page.replace('</head>', `${card(page)}\n  <meta name="build" content="${build}">\n${[...needed].map((name) => `  <link rel="modulepreload" href="${name}">`).join('\n')}\n</head>`));
edit('sw.js', (code) => code.replace('__BUILD__', build).replace('__FILES__', () => JSON.stringify(now)).replace('__LATER__', () => JSON.stringify(later)));
console.log(`dist/ ready: build ${build}, ${now.length} files kept offline, ${later.length} with the map, ${needed.size} scripts`);
