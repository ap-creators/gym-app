// The journeys stand (see tests/ui/README.md, «Стенд путей пользователя»): the whole app with
// the tester's own server instead of Supabase. This file stands where lib/supabase.js is and
// has its shape; every request goes as plain data to /__backend (tests/smoke/backend.mjs),
// which answers from a real PostgreSQL with the schema, the policies and the functions of the app.
import { connection } from '../../src/lib/connection.js';
import { createBrowserReadStore } from '../../src/lib/offlineReads.js';

const SESSION_KEY = 'journeys-session';
const listeners = new Set();

const readSession = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; } };
let session = readSession();

// The internet of the phone, for a journey that turns it off: localStorage 'journeys-network' is
// 'off', 'slow' (the answer about the session does not come yet) or absent.
const network = () => localStorage.getItem('journeys-network');

// Issue #207: what the server answered to a reading is kept on the phone, as lib/supabase.js keeps
// it (offlineReads.js), and stands in for the server while the internet is off.
const keptReads = createBrowserReadStore();
const READING_FUNCTIONS = ['get_my_subscription', 'performed_exercise_ids'];
const isReading = (request) => (request.kind === 'query' && request.action === 'select') || (request.kind === 'rpc' && READING_FUNCTIONS.includes(request.name));

async function send(request, userId = session?.user.id) {
  const key = userId && isReading(request) ? JSON.stringify(request) : null;
  if (network() === 'off') {
    connection.lost();
    const kept = key ? await keptReads.get(userId, key) : null;
    return kept ?? { data: null, error: { message: 'TypeError: Failed to fetch' } };
  }
  if (key && !connection.reachable) {
    // As offlineReads.js does: while the server is known not to answer, a reading is not sent.
    // The connection is asked about behind the answer; when it is back, the screens load again.
    void connection.look();
    return (await keptReads.get(userId, key)) ?? { data: null, error: { message: 'TypeError: Failed to fetch' } };
  }
  try {
    const response = await fetch('/__backend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(userId ? { 'x-user': userId } : {}) },
      body: JSON.stringify(request),
    });
    const result = await response.json();
    connection.answered();
    if (key && !result.error) void keptReads.put(userId, key, result);
    return result;
  } catch (error) {
    return { data: null, error: { message: `TypeError: Failed to fetch (${error.message})` } };
  }
}

function setSession(next, event) {
  session = next;
  if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next)); else localStorage.removeItem(SESSION_KEY);
  for (const listener of listeners) queueMicrotask(() => listener(event, session));
}

// The app opened by the link of a letter: the address brings the session, as supabase-js takes it.
const arrived = (async () => {
  const link = new URLSearchParams(window.location.hash.slice(1));
  const id = link.get('access_token');
  if (!id) return;
  const { data } = await send({ kind: 'auth', action: 'getUser' }, id);
  window.location.hash = '';
  if (data?.user) setSession({ access_token: id, token_type: 'bearer', refresh_token: link.get('refresh_token'), user: data.user }, link.get('type') === 'recovery' ? 'PASSWORD_RECOVERY' : 'SIGNED_IN');
})();

async function currentSession() {
  await arrived;
  while (network() === 'slow') await new Promise((resolve) => setTimeout(resolve, 100));
  // The token of a person who comes back after an hour has run out. Without the internet it cannot
  // be renewed: auth-js answers «no session» with this error and keeps the session stored.
  if (session && network() === 'off') return { data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 } };
  return { data: { session }, error: null };
}

class Query {
  constructor(table) { this.request = { kind: 'query', table, action: 'select', select: '*', filters: [], order: [] }; this.written = false; }
  select(columns = '*', options = {}) {
    this.request.select = columns;
    if (options.count) this.request.count = options.count;
    if (options.head) this.request.head = true;
    return this;
  }
  write(action, values, options = {}) { Object.assign(this.request, { action, values, select: null, ...options }); return this; }
  insert(values) { return this.write('insert', values); }
  update(values) { return this.write('update', values); }
  upsert(values, options = {}) { return this.write('upsert', values, { onConflict: options.onConflict ?? null, ignoreDuplicates: Boolean(options.ignoreDuplicates) }); }
  delete() { return this.write('delete', null); }
  filter(column, op, value, negate = false) {
    const [first, second] = String(column).split('.');
    this.request.filters.push(second ? { foreign: first, column: second, op, value, negate } : { column: first, op, value, negate });
    return this;
  }
  eq(column, value) { return this.filter(column, 'eq', value); }
  neq(column, value) { return this.filter(column, 'neq', value); }
  gt(column, value) { return this.filter(column, 'gt', value); }
  gte(column, value) { return this.filter(column, 'gte', value); }
  lt(column, value) { return this.filter(column, 'lt', value); }
  lte(column, value) { return this.filter(column, 'lte', value); }
  like(column, value) { return this.filter(column, 'like', value); }
  ilike(column, value) { return this.filter(column, 'ilike', value); }
  is(column, value) { return this.filter(column, 'is', value); }
  in(column, values) { return this.filter(column, 'in', values); }
  contains(column, value) { return this.filter(column, 'contains', value); }
  not(column, op, value) { return this.filter(column, op, value, true); }
  match(values) { for (const [column, value] of Object.entries(values)) this.eq(column, value); return this; }
  order(column, options = {}) {
    this.request.order.push({ column, ascending: options.ascending !== false, nullsFirst: options.nullsFirst, foreign: options.referencedTable ?? options.foreignTable ?? null });
    return this;
  }
  limit(count) { this.request.limit = count; return this; }
  range(from, to) { this.request.range = [from, to]; return this; }
  single() { this.request.single = 'single'; return this; }
  maybeSingle() { this.request.single = 'maybe'; return this; }
  abortSignal() { return this; }
  throwOnError() { return this; }
  then(resolve, reject) { return send(this.request).then(resolve, reject); }
}

const toBase64 = async (body) => {
  const bytes = new Uint8Array(body instanceof Blob ? await body.arrayBuffer() : body instanceof ArrayBuffer ? body : await new Blob([body]).arrayBuffer());
  let text = '';
  for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(text);
};

const bucket = (name) => ({
  upload: async (path, body, options = {}) => send({ kind: 'storage', action: 'upload', bucket: name, path, base64: await toBase64(body), contentType: options.contentType || body?.type || 'application/octet-stream', upsert: Boolean(options.upsert) }),
  createSignedUrl: (path) => send({ kind: 'storage', action: 'sign', bucket: name, path }),
  // The file itself: the server answers whether the person may read it, then gives the bytes.
  download: async (path) => {
    const signed = await send({ kind: 'storage', action: 'sign', bucket: name, path });
    if (signed.error) return { data: null, error: signed.error };
    try {
      const response = await fetch(signed.data.signedUrl);
      if (!response.ok) return { data: null, error: { name: 'StorageApiError', statusCode: String(response.status), message: 'Object not found' } };
      return { data: await response.blob(), error: null };
    } catch (error) {
      return { data: null, error: { name: 'StorageUnknownError', message: `TypeError: Failed to fetch (${error.message})` } };
    }
  },
  list: (prefix, options = {}) => send({ kind: 'storage', action: 'list', bucket: name, prefix, limit: options.limit }),
  copy: (path, to) => send({ kind: 'storage', action: 'copy', bucket: name, path, to }),
  remove: (paths) => send({ kind: 'storage', action: 'remove', bucket: name, paths }),
  getPublicUrl: (path) => ({ data: { publicUrl: `/__backend/file/${name}/${path}` } }),
});

export const isSupabaseConfigured = true;
export const isSupabaseReachable = async () => network() !== 'off';
connection.setProbe(isSupabaseReachable);
export const readStoredSession = () => readSession();
export const setOfflinePerson = () => {};
export const forgetKeptReads = () => keptReads.clear();
// For a journey: a phone whose storage the system has cleaned keeps no answers.
window.__journeysForgetKeptReads = forgetKeptReads;
export const supabase = {
  from: (table) => new Query(table),
  rpc: (name, args = {}) => { const call = send({ kind: 'rpc', name, args }); call.abortSignal = () => call; return call; },
  storage: { from: bucket },
  functions: {
    invoke: async (name, options = {}) => {
      if (name === 'delete-account') return send({ kind: 'auth', action: 'deleteUser' });
      // The payment provider, the push service, the mail are other parties: the request stops at
      // their door, where a journey reads it and says what they answer (server.doors, server.answer).
      return send({ kind: 'door', door: `function:${name}`, payload: options.body ?? null });
    },
  },
  auth: {
    getSession: currentSession,
    getUser: () => send({ kind: 'auth', action: 'getUser' }),
    onAuthStateChange: (listener) => {
      listeners.add(listener);
      currentSession().then(({ data }) => { if (listeners.has(listener)) listener('INITIAL_SESSION', data.session); });
      return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
    },
    signUp: async ({ email, password, options = {} }) => {
      const result = await send({ kind: 'auth', action: 'signUp', email, password, data: options.data, redirectTo: options.emailRedirectTo });
      if (result.data?.session) setSession(result.data.session, 'SIGNED_IN');
      return result;
    },
    signInWithPassword: async ({ email, password }) => {
      const result = await send({ kind: 'auth', action: 'signIn', email, password });
      // The app checks an old password this way too: the session then stays as it is.
      if (!result.error && session?.user.id !== result.data.user.id) setSession(result.data.session, 'SIGNED_IN');
      return result;
    },
    signOut: async () => { setSession(null, 'SIGNED_OUT'); return { error: null }; },
    updateUser: async (attributes, options = {}) => {
      const result = await send({ kind: 'auth', action: 'updateUser', ...attributes, redirectTo: options.emailRedirectTo });
      if (!result.error && session) setSession({ ...session, user: result.data.user }, 'USER_UPDATED');
      return result;
    },
    resetPasswordForEmail: (email, options = {}) => send({ kind: 'auth', action: 'recover', email, redirectTo: options.redirectTo }),
  },
  channel: () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} }),
  removeChannel: () => {},
};
