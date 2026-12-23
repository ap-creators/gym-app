// The journeys stand (see tests/ui/README.md, «Стенд путей пользователя»): the whole app with
// the tester's own server instead of Supabase. This file stands where lib/supabase.js is and
// has its shape; every request goes as plain data to /__backend (tests/smoke/backend.mjs),
// which answers from a real PostgreSQL with the schema, the policies and the functions of the app.
const SESSION_KEY = 'journeys-session';
const listeners = new Set();

const readSession = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; } };
let session = readSession();

async function send(request) {
  try {
    const response = await fetch('/__backend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(session ? { 'x-user': session.user.id } : {}) },
      body: JSON.stringify(request),
    });
    return await response.json();
  } catch (error) {
    return { data: null, error: { message: `TypeError: Failed to fetch (${error.message})` } };
  }
}

function setSession(next, event) {
  session = next;
  if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next)); else localStorage.removeItem(SESSION_KEY);
  for (const listener of listeners) queueMicrotask(() => listener(event, session));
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
  copy: (path, to) => send({ kind: 'storage', action: 'copy', bucket: name, path, to }),
  remove: (paths) => send({ kind: 'storage', action: 'remove', bucket: name, paths }),
  getPublicUrl: (path) => ({ data: { publicUrl: `/__backend/file/${name}/${path}` } }),
});

export const isSupabaseConfigured = true;
export const isSupabaseReachable = async () => true;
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
    getSession: async () => ({ data: { session }, error: null }),
    getUser: () => send({ kind: 'auth', action: 'getUser' }),
    onAuthStateChange: (listener) => {
      listeners.add(listener);
      queueMicrotask(() => listener('INITIAL_SESSION', session));
      return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
    },
    signUp: async ({ email, password, options = {} }) => {
      const result = await send({ kind: 'auth', action: 'signUp', email, password, data: options.data });
      if (!result.error) setSession(result.data.session, 'SIGNED_IN');
      return result;
    },
    signInWithPassword: async ({ email, password }) => {
      const result = await send({ kind: 'auth', action: 'signIn', email, password });
      // The app checks an old password this way too: the session then stays as it is.
      if (!result.error && session?.user.id !== result.data.user.id) setSession(result.data.session, 'SIGNED_IN');
      return result;
    },
    signOut: async () => { setSession(null, 'SIGNED_OUT'); return { error: null }; },
    updateUser: async (attributes) => {
      const result = await send({ kind: 'auth', action: 'updateUser', ...attributes });
      if (!result.error && session) setSession({ ...session, user: result.data.user }, 'USER_UPDATED');
      return result;
    },
    resetPasswordForEmail: (email, options = {}) => send({ kind: 'door', door: 'mail:reset-password', payload: { email, redirectTo: options.redirectTo ?? null } }),
  },
  channel: () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} }),
  removeChannel: () => {},
};
