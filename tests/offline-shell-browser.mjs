// Issue #207, in a real browser: the built app opens with its server taken away, and a version
// published later is not hidden by what the phone kept.
//
//   node tests/offline-shell-browser.mjs [dist]
//
// Needs a build (`pnpm run build`); the deploy runs it against the very files it publishes.
// tests/offline-shell.mjs checks the rules of public/sw.js one by one without a browser.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './smoke/browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.resolve(process.argv[2] ?? path.join(root, 'dist'));
const BASE = '/gym-app/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const TEXT = ['.html', '.js', '.css'];

const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error(`No build in ${dist}: run the build first.`);
const shell = JSON.parse(read('sw.js').match(/^const SHELL = (\{.*\});\r?$/m)?.[1] ?? 'null');
if (!shell?.files?.length) throw new Error('The built sw.js names no files to keep: the build did not fill SHELL.');
const entry = read('index.html').match(/<script[^>]+src="[^"]*\/(assets\/[^"/]+\.js)"/)?.[1];
if (!entry) throw new Error('The built page names no script.');

// The version published later: the same files, but the script of the page has another name and
// the worker another build, as after any change of the code. The old script is gone from the server.
const next = { build: `${shell.build}-next`, entry: entry.replace(/\.js$/, '-next.js') };
const later = (text) => text.replaceAll(path.basename(entry), path.basename(next.entry)).replaceAll(`"build":${JSON.stringify(shell.build)}`, `"build":${JSON.stringify(next.build)}`);

let published = 'first';
let port = 0;
function serve() {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (!url.pathname.startsWith(BASE)) { response.writeHead(404).end(); return; }
    let name = decodeURIComponent(url.pathname.slice(BASE.length)) || 'index.html';
    if (published === 'later') {
      if (name === entry) { response.writeHead(404).end('Not found'); return; }
      if (name === next.entry) name = entry;
    }
    const file = path.join(dist, name);
    if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { response.writeHead(404).end('Not found'); return; }
    const extension = path.extname(file);
    // Ten minutes in the cache of the browser, as on the real hosting.
    response.writeHead(200, { 'content-type': TYPES[extension] ?? 'application/octet-stream', 'cache-control': 'max-age=600' });
    if (published === 'later' && TEXT.includes(extension)) response.end(later(fs.readFileSync(file, 'utf8')));
    else fs.createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => { port = server.address().port; resolve(server); }));
}
const stop = (server) => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });

const browser = await launchBrowser({ timeout: 15000 });
const page = await browser.newPage();
const seen = () => page.evaluate(`(async () => ({
  controlled: Boolean(navigator.serviceWorker.controller),
  kept: Object.fromEntries(await Promise.all((await caches.keys()).map(async (name) => [name, (await (await caches.open(name)).keys()).length]))),
  script: [...document.querySelectorAll('script[src]')].map((item) => item.getAttribute('src')).join(','),
  bootError: document.getElementById('boot-error') ? !document.getElementById('boot-error').hidden : false,
}))()`);
const keptWhole = (build) => page.until(async () => { const now = await seen(); return now.controlled && now.kept[`gym-shell-${build}`] === shell.files.length; }, `the worker to keep the ${shell.files.length} files of the build «${build}»`, 30000);
const opens = async (what) => {
  await page.reload();
  await page.see('.auth-card');
  const now = await seen();
  if (now.bootError) throw new Error(`${what}: the page says it could not start`);
  return now;
};

let server = await serve();
let failure = null;
try {
  await page.goto(`http://127.0.0.1:${port}${BASE}`);
  await page.see('.auth-card');
  await keptWhole(shell.build);
  const first = await seen();
  if (!first.script.includes(entry)) throw new Error(`the page runs ${first.script}, not ${entry}`);

  await stop(server);
  const alone = await opens('without a server');
  if (alone.script !== first.script) throw new Error('without a server another build opened');

  // A new version is published while the phone still holds the old one.
  published = 'later';
  server = await serve();
  const updated = await opens('after a new version');
  if (!updated.script.includes(next.entry)) throw new Error('the kept page hid the new version');
  await keptWhole(next.build);

  await stop(server);
  const aloneAgain = await opens('without a server after the update');
  if (aloneAgain.script !== updated.script) throw new Error('without a server the old build came back after the update');
  if (Object.keys(aloneAgain.kept).filter((name) => name.startsWith('gym-shell-')).length > 2) throw new Error(`more than two builds are kept: ${Object.keys(aloneAgain.kept).join(', ')}`);
} catch (error) {
  failure = error;
} finally {
  await page.close().catch(() => {});
  await browser.close().catch(() => {});
  await stop(server).catch(() => {});
}
if (failure) { console.error(`Offline shell in a browser: ${failure.message}`); process.exit(1); }
console.log(`Offline shell in a browser passed: ${shell.files.length} files kept, the app opens without a server, a later version replaces the kept one.`);
process.exit(0);
