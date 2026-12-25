// The app's files on the phone (#207): with them the app opens without a connection.
// The build writes its own files into the next line (vite.config.js); as it stands here, in a
// local `vite dev`, the list is empty and nothing is kept.
const SHELL = { build: 'dev', files: [] };

const SCOPE = new URL('./', self.location).pathname;
const SHELL_PREFIX = 'gym-shell-';
const SHELL_CACHE = SHELL_PREFIX + SHELL.build;
const MEDIA_CACHE = 'gym-media-v1';
const FONT_CACHE = 'gym-fonts-v1';
const PAGE = SCOPE + 'index.html';
// Pictures seen once (exercise animations, recipes, sports nutrition) stay for the next time
// without a connection. The oldest make room: the whole gallery is hundreds of megabytes.
const MEDIA_LIMIT = 300;
const MEDIA_FILE = /^assets\/.+\.(?:webp|png|jpe?g|gif|svg|avif)$/i;
const BUILD_FILE = /^assets\/[^/]+\.(?:js|css)$/i;
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
// A page that does not come in this time opens from the phone: a weak connection in a gym must
// not hold the app on a white screen.
const PAGE_PATIENCE_MS = 4000;

// A build is kept whole or not at all. The page is asked from the server again, past the
// browser's own copy, and must name start files of this very build: an older page with the
// files of a newer build would open as «Не удаётся загрузить приложение» without a connection.
async function keepShell() {
  // The other files carry their contents in their names and may come from the browser's own copy.
  const responses = await Promise.all(SHELL.files.map((file) => fetch(new Request(SCOPE + file, file === 'index.html' ? { cache: 'reload' } : {}))));
  const missing = SHELL.files.filter((_, index) => !responses[index].ok);
  if (missing.length) throw new Error(`The build is not whole on the server yet: ${missing.join(', ')}`);
  const page = await responses[SHELL.files.indexOf('index.html')].clone().text();
  const named = [...page.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((match) => new URL(match[1], self.location.origin + PAGE).pathname);
  const foreign = named.filter((path) => path.startsWith(SCOPE) && !SHELL.files.includes(path.slice(SCOPE.length)));
  if (foreign.length) throw new Error(`The page on the server is of another build: ${foreign.join(', ')}`);
  const cache = await caches.open(SHELL_CACHE);
  await Promise.all(SHELL.files.map((file, index) => cache.put(SCOPE + file, responses[index])));
}

self.addEventListener('install', (event) => {
  // A failed install leaves the build before it at work; the browser tries again on the next visit.
  event.waitUntil((SHELL.files.length ? keepShell().catch(async (error) => { await caches.delete(SHELL_CACHE); throw error; }) : Promise.resolve())
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // This build and the one before it stay: a page of the previous build may still be open and
    // fetch its sections on demand.
    const shells = (await caches.keys()).filter((name) => name.startsWith(SHELL_PREFIX) && name !== SHELL_CACHE);
    await Promise.all(shells.slice(0, -1).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function kept(key) {
  const own = await (await caches.open(SHELL_CACHE)).match(key);
  return own ?? caches.match(key);
}

// The page comes from the server whenever it answers, so a new version is never hidden by the
// copy on the phone. The copy stands in when the server is silent or slow.
async function pageResponse(request) {
  const fromServer = fetch(request);
  const patience = new Promise((resolve) => setTimeout(resolve, PAGE_PATIENCE_MS, null));
  try {
    const response = await Promise.race([fromServer, patience]);
    if (response?.ok) return response;
    fromServer.catch(() => {});
    return (await kept(PAGE)) ?? (response || fromServer);
  } catch (error) {
    const page = await kept(PAGE);
    if (page) return page;
    throw error;
  }
}

async function keepMedia(request, response) {
  const cache = await caches.open(MEDIA_CACHE);
  await cache.put(request, response);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MEDIA_LIMIT)).map((key) => cache.delete(key)));
}

// The kept copy at once, and a fresh one fetched behind it for the next time.
function keptThenFresh(event, request, cacheName, fresh = () => fetch(request)) {
  return (async () => {
    const cached = await caches.match(request);
    const update = fresh().then((response) => {
      if (response.status === 200) {
        const copy = response.clone();
        event.waitUntil((cacheName === MEDIA_CACHE ? keepMedia(request, copy) : caches.open(cacheName).then((cache) => cache.put(request, copy))).catch(() => {}));
      }
      return response;
    });
    if (!cached) return update;
    event.waitUntil(update.catch(() => {}));
    return cached;
  })();
}

async function buildFileResponse(request) {
  const cached = await kept(request);
  if (cached) return cached;
  const response = await fetch(request);
  // A file of a build this worker was not made for: the page was updated before the worker.
  if (response.status === 200) (await caches.open(SHELL_CACHE)).put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !SHELL.files.length) return;
  const url = new URL(request.url);
  if (FONT_HOSTS.includes(url.hostname)) {
    // The stylesheet is asked for without CORS and would come back opaque; asked with it, the same
    // answer can be kept as an ordinary one.
    event.respondWith(keptThenFresh(event, request, FONT_CACHE, () => fetch(request.url, { mode: 'cors', credentials: 'omit' })));
    return;
  }
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  const path = url.pathname.slice(SCOPE.length);
  // The published version and this file itself are always asked from the server.
  if (path === 'version.json' || path === 'sw.js') return;
  if (request.mode === 'navigate') { event.respondWith(pageResponse(request)); return; }
  if (request.headers.has('range')) return;
  if (SHELL.files.includes(path) || BUILD_FILE.test(path)) { event.respondWith(buildFileResponse(request)); return; }
  if (MEDIA_FILE.test(path)) event.respondWith(keptThenFresh(event, request, MEDIA_CACHE));
});

self.addEventListener('push', (event) => {
  let payload;
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { body: event.data?.text?.() || '' }; }
  const title = payload.title || 'GYM';
  const options = { body: payload.body || 'У вас новое уведомление.', icon: '/gym-app/assets/app-icon.svg', badge: '/gym-app/assets/app-icon.svg', data: { url: payload.url || '/gym-app/' } };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url || '/gym-app/';
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    const existing = windows.find((client) => 'focus' in client);
    if (existing) { existing.navigate(target); return existing.focus(); }
    return clients.openWindow(target);
  }));
});
