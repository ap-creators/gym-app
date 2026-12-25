// Issue #207, step 1: the app opens without a connection, and a new version is never held back
// by what the phone kept. public/sw.js runs here as the browser runs it, against a server and a
// cache storage played by this file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { appShell } from '../vite.config.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const workerSource = read('public/sw.js');
const SHELL_LINE = "const SHELL = { build: 'dev', files: [] };";
assert.ok(workerSource.includes(SHELL_LINE), 'The line the build writes its files into');

const ORIGIN = 'https://app.example';
const SCOPE = '/gym-app/';
const pageOf = (build) => `<html><head><link rel="stylesheet" href="${SCOPE}assets/index-${build}.css"><script type="module" src="${SCOPE}assets/index-${build}.js"></script><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter&display=swap"></head>build ${build}</html>`;
const filesOf = (build) => ['index.html', `assets/index-${build}.js`, `assets/index-${build}.css`, `assets/StatisticsScreen-${build}.js`, 'manifest.webmanifest', 'assets/app-icon.svg'];

// The phone: its cache storage outlives a worker, as in a browser.
function phone() {
  const stores = new Map();
  const urlOf = (key) => new URL(String(key?.url ?? key), ORIGIN + SCOPE).href;
  const cacheOf = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      match: async (key) => entries.get(urlOf(key))?.clone(),
      put: async (key, response) => { entries.delete(urlOf(key)); entries.set(urlOf(key), response); },
      delete: async (key) => entries.delete(urlOf(key)),
      keys: async () => [...entries.keys()].map((url) => ({ url })),
    };
  };
  return {
    stores,
    caches: {
      open: async (name) => cacheOf(name),
      keys: async () => [...stores.keys()],
      delete: async (name) => stores.delete(name),
      match: async (key) => { for (const entries of stores.values()) { const found = entries.get(urlOf(key)); if (found) return found.clone(); } return undefined; },
    },
  };
}

// The server and the network. `files` maps an address to its text; `slow` holds every answer back.
function server() {
  const state = { up: true, slowMs: 0, files: new Map(), asked: [] };
  state.publish = (build) => {
    state.files.set(`${SCOPE}index.html`, pageOf(build));
    state.files.set(SCOPE, pageOf(build));
    for (const file of filesOf(build).slice(1)) state.files.set(SCOPE + file, `${file} of ${build}`);
    state.files.set(`${SCOPE}version.json`, JSON.stringify({ version: build }));
  };
  state.fetch = async (input, init = {}) => {
    const url = new URL(String(input?.url ?? input), ORIGIN + SCOPE);
    state.asked.push({ path: url.host === 'app.example' ? url.pathname + url.search : url.href, cache: input?.cache ?? init.cache ?? 'default', mode: init.mode ?? input?.mode ?? null });
    if (state.slowMs) await new Promise((resolve) => setTimeout(resolve, state.slowMs));
    if (!state.up) throw new TypeError('Failed to fetch');
    // The page is the same whatever its address carries after «?».
    const key = url.host !== 'app.example' ? url.href : url.pathname === SCOPE ? SCOPE : url.pathname + url.search;
    if (!state.files.has(key)) return new Response('Not found', { status: 404 });
    return new Response(state.files.get(key), { status: 200 });
  };
  return state;
}

// One worker of one build on a phone. Timers run a hundred times faster: the patience of the
// worker is four seconds.
function worker({ build, files = build ? filesOf(build) : [], device, net }) {
  const handlers = {};
  const claimed = [];
  class WorkerRequest {
    constructor(url, init = {}) {
      this.url = new URL(String(url), ORIGIN + SCOPE).href;
      this.method = init.method ?? 'GET';
      this.mode = init.mode ?? 'cors';
      this.cache = init.cache ?? 'default';
      this.headers = new Headers(init.headers ?? {});
    }
  }
  const self = {
    location: new URL(`${ORIGIN}${SCOPE}sw.js`),
    addEventListener: (type, handler) => { handlers[type] = handler; },
    skipWaiting: async () => { claimed.push('skipWaiting'); },
    clients: { claim: async () => { claimed.push('claim'); }, matchAll: async () => [], openWindow: async () => {} },
    registration: { showNotification: async () => {} },
  };
  const context = vm.createContext({
    self, caches: device.caches, clients: self.clients, fetch: net.fetch, Request: WorkerRequest, Response, Headers, URL, Promise,
    setTimeout: (work, ms, ...args) => setTimeout(work, ms / 100, ...args), console,
  });
  vm.runInContext(build ? workerSource.replace(SHELL_LINE, `const SHELL = ${JSON.stringify({ build, files })};`) : workerSource, context);

  async function lifecycle(type) {
    const pending = [];
    handlers[type]({ waitUntil: (work) => pending.push(work) });
    await Promise.all(pending);
  }
  // What the page gets for a request: the worker's answer, or `undefined` when the worker leaves
  // the request to the browser.
  async function ask(target, { mode = 'cors', method = 'GET', headers } = {}) {
    let answer;
    const background = [];
    const request = new WorkerRequest(target, { mode, method, headers });
    handlers.fetch({ request, respondWith: (work) => { answer = work; }, waitUntil: (work) => background.push(Promise.resolve(work).catch(() => {})) });
    if (answer === undefined) return undefined;
    const response = await answer;
    await Promise.all(background);
    return response;
  }
  const textOf = async (target, options) => (await ask(target, options))?.text();
  return { install: () => lifecycle('install'), activate: () => lifecycle('activate'), ask, textOf, claimed, handlers };
}

const device = phone();
const net = server();
net.publish('b1');

// --- A build is kept whole when its worker is installed ---
const first = worker({ build: 'b1', device, net });
await first.install();
await first.activate();
assert.deepEqual(first.claimed, ['skipWaiting', 'claim'], 'A new worker takes over at once: the page it serves is asked from the server anyway');
assert.deepEqual([...device.stores.get('gym-shell-b1').keys()].map((url) => new URL(url).pathname).sort(), filesOf('b1').map((file) => SCOPE + file).sort());
assert.equal(net.asked.find((request) => request.path === `${SCOPE}index.html`).cache, 'reload', "The page is asked past the browser's own copy");
assert.equal(net.asked.find((request) => request.path === `${SCOPE}assets/index-b1.js`).cache, 'default', 'A file named by its contents may come from that copy');

// --- With a connection the page always comes from the server ---
assert.match(await first.textOf(SCOPE, { mode: 'navigate' }), /build b1/);
net.publish('b2');
assert.match(await first.textOf(`${SCOPE}?app_version=b2`, { mode: 'navigate' }), /build b2/, 'A new version is never hidden by the kept page');
assert.equal(await first.textOf(`${SCOPE}assets/index-b2.js`), 'assets/index-b2.js of b2', 'The files of the new page come from the server');
assert.equal(await first.ask(`${SCOPE}version.json?t=1`), undefined, 'The published version is asked from the server by the browser itself');
assert.equal(await first.ask(`${SCOPE}sw.js`), undefined, 'So is the worker');
assert.equal(await first.ask(`${SCOPE}`, { mode: 'navigate', method: 'POST' }), undefined);
assert.equal(await first.ask('https://project.supabase.co/rest/v1/programs?select=*'), undefined, 'Requests to the server of data are not the worker\'s business');
assert.equal(await first.ask(`${SCOPE}assets/clip.mp4`, { headers: { range: 'bytes=0-' } }), undefined, 'A part of a file is never answered from a kept whole');

// --- Without a connection the app opens from the phone ---
net.up = false;
assert.match(await first.textOf(SCOPE, { mode: 'navigate' }), /build b1/, 'The page kept with its build');
assert.match(await first.textOf(`${SCOPE}?app_version=b2`, { mode: 'navigate' }), /build b1/, 'whatever the address carries');
assert.equal(await first.textOf(`${SCOPE}assets/index-b1.js`), 'assets/index-b1.js of b1');
assert.equal(await first.textOf(`${SCOPE}assets/StatisticsScreen-b1.js`), 'assets/StatisticsScreen-b1.js of b1', 'A section opened for the first time without a connection is there too');
assert.equal(await first.textOf(`${SCOPE}assets/index-b2.js`), 'assets/index-b2.js of b2', 'A file fetched once stays');
assert.equal(await first.textOf(`${SCOPE}manifest.webmanifest`), 'manifest.webmanifest of b1');
await assert.rejects(first.ask(`${SCOPE}assets/index-b9.js`), /Failed to fetch/, 'A file the phone never had fails as it would without a worker');

// --- A server that is slow, or answers with an error, does not hold the app on a white screen ---
net.up = true;
net.slowMs = 120;
assert.match(await first.textOf(SCOPE, { mode: 'navigate' }), /build b1/, 'After four seconds of silence the kept page opens');
net.slowMs = 0;
net.files.delete(SCOPE);
assert.match(await first.textOf(SCOPE, { mode: 'navigate' }), /build b1/, 'An error page of the hosting is not shown in place of the app');
net.publish('b2');

// --- Pictures stay once seen, and follow the server ---
net.files.set(`${SCOPE}assets/exercise-animations/10-0-light.webp?v=1`, 'clip');
net.files.set(`${SCOPE}assets/nutrition/photos/soup.webp`, 'soup');
assert.equal(await first.textOf(`${SCOPE}assets/exercise-animations/10-0-light.webp?v=1`), 'clip');
assert.equal(await first.textOf(`${SCOPE}assets/nutrition/photos/soup.webp`), 'soup');
net.files.set(`${SCOPE}assets/nutrition/photos/soup.webp`, 'new soup');
assert.equal(await first.textOf(`${SCOPE}assets/nutrition/photos/soup.webp`), 'soup', 'The kept picture at once');
assert.equal(await first.textOf(`${SCOPE}assets/nutrition/photos/soup.webp`), 'new soup', 'and the replaced one the next time');
net.up = false;
assert.equal(await first.textOf(`${SCOPE}assets/exercise-animations/10-0-light.webp?v=1`), 'clip', 'An animation seen before plays without a connection');
net.up = true;
for (let index = 0; index < 320; index += 1) {
  net.files.set(`${SCOPE}assets/sportpit/square/${index}.webp`, 'photo');
  await first.ask(`${SCOPE}assets/sportpit/square/${index}.webp`);
}
assert.equal(device.stores.get('gym-media-v1').size, 300, 'The oldest pictures make room: the gallery is hundreds of megabytes');

// --- The font of the app is kept like a picture ---
net.files.set('https://fonts.googleapis.com/css2?family=Inter&display=swap', '@font-face{}');
assert.equal(await first.textOf('https://fonts.googleapis.com/css2?family=Inter&display=swap', { mode: 'no-cors' }), '@font-face{}');
assert.equal(net.asked.at(-1).mode, 'cors', 'Asked with CORS, the stylesheet can be kept as an ordinary answer');
net.up = false;
assert.equal(await first.textOf('https://fonts.googleapis.com/css2?family=Inter&display=swap', { mode: 'no-cors' }), '@font-face{}');
net.up = true;

// --- A new build replaces the kept one only when it is whole ---
// The hosting still gives the page of the build before: the phone must not keep a page with files of another build.
net.publish('b1');
for (const file of filesOf('b2').slice(1)) net.files.set(SCOPE + file, `${file} of b2`);
const early = worker({ build: 'b2', device, net });
await assert.rejects(early.install(), /another build/);
assert.equal(device.stores.has('gym-shell-b2'), false, 'Nothing of a half-published build stays');
assert.ok(device.stores.has('gym-shell-b1'), 'The build before goes on working');
// A file of the build is not on the server yet.
net.publish('b2');
net.files.delete(`${SCOPE}assets/StatisticsScreen-b2.js`);
await assert.rejects(worker({ build: 'b2', device, net }).install(), /not whole/);
assert.equal(device.stores.has('gym-shell-b2'), false);

net.publish('b2');
const second = worker({ build: 'b2', device, net });
await second.install();
await second.activate();
assert.deepEqual([...device.stores.keys()].filter((name) => name.startsWith('gym-shell-')), ['gym-shell-b1', 'gym-shell-b2'], 'The build before stays for a page of it that is still open');
net.up = false;
assert.match(await second.textOf(SCOPE, { mode: 'navigate' }), /build b2/, 'Without a connection the newest whole build opens');
assert.equal(await second.textOf(`${SCOPE}assets/StatisticsScreen-b1.js`), 'assets/StatisticsScreen-b1.js of b1');
net.up = true;
net.publish('b3');
const third = worker({ build: 'b3', device, net });
await third.install();
await third.activate();
assert.deepEqual([...device.stores.keys()].filter((name) => name.startsWith('gym-shell-')), ['gym-shell-b2', 'gym-shell-b3'], 'Older builds leave the phone');
assert.ok(device.stores.has('gym-media-v1'), 'The pictures stay');

// --- A local `vite dev` keeps nothing and touches no request ---
{
  const local = worker({ build: null, device: phone(), net });
  await local.install();
  await local.activate();
  assert.equal(await local.ask(SCOPE, { mode: 'navigate' }), undefined);
  assert.equal(await local.ask(`${SCOPE}assets/index-b3.js`), undefined);
}

// --- Notifications are still the worker's ---
assert.equal(typeof third.handlers.push, 'function');
assert.equal(typeof third.handlers.notificationclick, 'function');

// --- The build writes its files into the worker ---
{
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-shell-'));
  try {
    fs.copyFileSync(new URL('../public/sw.js', import.meta.url), path.join(outDir, 'sw.js'));
    const plugin = appShell();
    plugin.configResolved({ root: outDir, build: { outDir: '.' } });
    const bundle = { 'index.html': {}, 'assets/index-AAA.js': {}, 'assets/index-AAA.js.map': {}, 'assets/index-BBB.css': {} };
    const named = process.env.VITE_APP_BUILD_ID;
    process.env.VITE_APP_BUILD_ID = 'c0ffee';
    plugin.writeBundle({}, bundle);
    const written = /const SHELL = (\{.*\});/.exec(fs.readFileSync(path.join(outDir, 'sw.js'), 'utf8'));
    assert.deepEqual(JSON.parse(written[1]), { build: 'c0ffee', files: ['assets/index-AAA.js', 'assets/index-BBB.css', 'index.html', 'manifest.webmanifest', 'assets/app-icon.svg'] });
    // A build made by hand is named by its files, so two different ones are two workers.
    delete process.env.VITE_APP_BUILD_ID;
    fs.copyFileSync(new URL('../public/sw.js', import.meta.url), path.join(outDir, 'sw.js'));
    plugin.writeBundle({}, bundle);
    const byFiles = JSON.parse(/const SHELL = (\{.*\});/.exec(fs.readFileSync(path.join(outDir, 'sw.js'), 'utf8'))[1]).build;
    assert.match(byFiles, /^[a-f0-9]{16}$/);
    assert.throws(() => plugin.writeBundle({}, { 'assets/index-AAA.js': {} }), /no index\.html/);
    if (named !== undefined) process.env.VITE_APP_BUILD_ID = named;
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}
assert.match(read('vite.config.js'), /plugins: \[react\(\), appShell\(\)\]/);
for (const extra of ['manifest.webmanifest', 'assets/app-icon.svg']) assert.ok(fs.existsSync(new URL(`../public/${extra}`, import.meta.url)), `public/${extra} is kept with every build`);

// --- Every person of a published build gets the worker ---
const main = read('src/main.jsx');
assert.match(main, /if \(build && build !== 'dev'\) registerAppShell\(\);/, 'Not in a local build: a kept page would hide the edits');
const shell = read('src/lib/appShell.js');
assert.match(shell, /navigator\.serviceWorker\.register\(appShellUrl\(\)\)/);
assert.match(shell, /`\$\{import\.meta\.env\.BASE_URL\}sw\.js`/, 'The same file notifications register: one worker for both');
assert.match(read('src/lib/pushNotifications.js'), /register\(import\.meta\.env\.BASE_URL \+ 'sw\.js'\)/);
assert.match(read('src/components/AppUpdateNotice.jsx'), /version\.json\?t=\$\{Date\.now\(\)\}`, \{ cache:'no-store' \}/, 'The check for a new version goes to the server');

console.log('Offline shell contracts passed.');
