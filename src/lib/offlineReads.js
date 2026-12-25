import { isNetworkError } from './requestResilience.js';

// What the server last answered to every question the app asked it, kept on the phone (#207).
// Without a connection the same question gets the kept answer, so a screen opens with the data it
// showed the last time. Answers are kept per person and leave the phone when the person signs out.
//
// Only reading is kept. A change made without a connection is still refused with «Нет связи»:
// sending changes later is the second step of #207.

const DATABASE = 'gym-offline';
const STORE = 'reads';
// More than a person's screens ask in a month of use; the oldest answers make room.
const KEPT_ANSWERS = 800;
const TRIM_EVERY = 50;
// A single answer bigger than this is not worth the phone's storage.
const ANSWER_LIMIT_BYTES = 4_000_000;

const idOf = (user, key) => `${user}\n${key}`;

function settled(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// IndexedDB behind three calls. A phone that refuses storage (private mode, no space) simply keeps
// nothing: every call then resolves as if the store were empty.
export function createBrowserReadStore(indexedDB = globalThis.indexedDB) {
  let opening = null;
  let writes = 0;
  function open() {
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('savedAt', 'savedAt');
        store.createIndex('user', 'user');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('The store of kept answers is blocked.'));
    }).catch((error) => { opening = null; throw error; });
    return opening;
  }
  const store = async (mode) => (await open()).transaction(STORE, mode).objectStore(STORE);

  async function trim() {
    const reads = await store('readwrite');
    let extra = (await settled(reads.count())) - KEPT_ANSWERS;
    if (extra <= 0) return;
    await new Promise((resolve, reject) => {
      const walk = reads.index('savedAt').openCursor();
      walk.onerror = () => reject(walk.error);
      walk.onsuccess = () => {
        const cursor = walk.result;
        if (!cursor || extra <= 0) { resolve(); return; }
        cursor.delete(); extra -= 1; cursor.continue();
      };
    });
  }

  return {
    async get(user, key) {
      if (!indexedDB) return null;
      try { return (await settled((await store('readonly')).get(idOf(user, key))))?.value ?? null; } catch { return null; }
    },
    async put(user, key, value) {
      if (!indexedDB) return;
      try {
        await settled((await store('readwrite')).put({ id: idOf(user, key), user, value, savedAt: Date.now() }));
        writes += 1;
        if (writes % TRIM_EVERY === 0) await trim();
      } catch { /* Kept answers are a convenience: a full or closed store must not break a request. */ }
    },
    async clear() {
      if (!indexedDB) return;
      try { await settled((await store('readwrite')).clear()); } catch { /* Nothing was kept. */ }
    },
  };
}

// For tests and for a page without IndexedDB.
export function createMemoryReadStore() {
  const kept = new Map();
  return {
    async get(user, key) { return kept.get(idOf(user, key)) ?? null; },
    async put(user, key, value) { kept.set(idOf(user, key), value); },
    async clear() { kept.clear(); },
    get size() { return kept.size; },
  };
}

// Functions of the server that only read: their answers are kept like those of a table.
const READING_FUNCTIONS = new Set(['get_my_subscription', 'performed_exercise_ids']);

const urlOf = (input) => String(input?.url ?? input);
const headerOf = (input, init, name) => new Headers(init?.headers ?? input?.headers ?? {}).get(name) ?? '';

// The person a request is made for, read from the token it carries. The app's own key, which
// supabase-js sends when there is no session, names nobody.
export function personOfToken(token) {
  const payload = String(token ?? '').split('.')[1];
  if (!payload) return null;
  try {
    const text = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decodeURIComponent([...text].map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''))).sub ?? null;
  } catch {
    return null;
  }
}

function describeRequest(input, init) {
  const url = new URL(urlOf(input));
  const method = (init?.method || input?.method || 'GET').toUpperCase();
  const area = /^\/(rest|auth|storage|functions)\/v1\//.exec(url.pathname)?.[1] ?? null;
  const calledFunction = /^\/rest\/v1\/rpc\/([^/]+)$/.exec(url.pathname)?.[1] ?? null;
  const reading = area === 'rest' && (['GET', 'HEAD'].includes(method) || (method === 'POST' && READING_FUNCTIONS.has(calledFunction)));
  // The same address is asked for a list, for one row and for a count: the headers tell which.
  const key = reading
    ? [method, url.pathname + url.search, headerOf(input, init, 'accept'), headerOf(input, init, 'prefer'), calledFunction ? String(init?.body ?? '') : ''].join(' ')
    : null;
  return { area, key, person: personOfToken(headerOf(input, init, 'authorization').replace(/^Bearer\s+/i, '')) };
}

const KEPT_HEADERS = ['content-type', 'content-range', 'content-profile', 'preference-applied'];

async function toKept(response) {
  const body = await response.text();
  if (body.length > ANSWER_LIMIT_BYTES) return null;
  return { status: response.status, statusText: response.statusText, headers: KEPT_HEADERS.flatMap((name) => (response.headers.has(name) ? [[name, response.headers.get(name)]] : [])), body };
}

function fromKept(kept) {
  // An answer without a body (a count asked with HEAD, 204) may not be given one.
  const bodiless = kept.status === 204 || kept.status === 304 || kept.body === '';
  return new Response(bodiless ? null : kept.body, { status: kept.status, statusText: kept.statusText, headers: kept.headers });
}

const lostConnection = () => new TypeError('Failed to fetch');
// The same for a reading that is not sent at all, as an answer instead of an exception:
// supabase-js repeats a reading that threw three more times over seven seconds, and the screen
// would wait that long to say «Нет связи». The words are the ones the app tells a lost connection by.
const notAsked = () => new Response(JSON.stringify({ message: 'TypeError: Failed to fetch', details: 'Not sent: the phone is without a connection.', hint: '', code: '' }), {
  status: 504, statusText: 'No connection', headers: { 'content-type': 'application/json' },
});

// Wraps the fetch of the Supabase client.
//   store        where the answers are kept;
//   connection   told about every lost and every answered request (connection.js);
//   knownPerson  the person the app is open for, when the request itself names nobody: the token
//                could not be renewed without a connection and supabase-js sent the app's key.
export function createOfflineReadFetch(baseFetch, { store, connection, knownPerson = () => null }) {
  return async function offlineReadFetch(input, init = {}) {
    const request = describeRequest(input, init);
    // Signing in and renewing the token are the way back to the server: always sent.
    if (!request.area || request.area === 'auth') return tracked(input, init);

    const person = request.person ?? knownPerson();
    if (!person) return tracked(input, init);
    if (!request.person) {
      // Sent as it is, the server would answer as to a stranger: empty lists instead of the
      // person's data, and a refusal for every change. Nothing is sent.
      if (!request.key) throw lostConnection();
      const kept = await store.get(person, request.key);
      return kept ? fromKept(kept) : notAsked();
    }
    if (!request.key) return tracked(input, init);

    if (!connection.reachable) {
      // Known to be without a connection: the kept answer at once, or «Нет связи» at once. The
      // connection is asked about behind the answer; when it is back, the screens load again.
      void connection.look();
      const kept = await store.get(person, request.key);
      return kept ? fromKept(kept) : notAsked();
    }
    let response;
    try {
      response = await tracked(input, init);
    } catch (error) {
      if ((init.signal ?? input?.signal)?.aborted || !isNetworkError(error)) throw error;
      const kept = await store.get(person, request.key);
      if (!kept) throw error;
      return fromKept(kept);
    }
    if (response.ok) {
      const copy = response.clone();
      void toKept(copy).then((kept) => (kept ? store.put(person, request.key, kept) : null)).catch(() => {});
    }
    return response;
  };

  async function tracked(input, init) {
    try {
      const response = await baseFetch(input, init);
      connection.answered();
      return response;
    } catch (error) {
      if (!(init.signal ?? input?.signal)?.aborted && isNetworkError(error)) connection.lost();
      throw error;
    }
  }
}
