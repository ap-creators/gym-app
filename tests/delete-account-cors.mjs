import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { runInNewContext } from 'node:vm';

// The app deletes an account from the browser: AccountScreen calls
// supabase.functions.invoke('delete-account'). The browser sends an OPTIONS preflight first and
// drops any answer without CORS headers, so the function must answer both. This test runs the
// real handler with a stubbed Deno and a stubbed Supabase admin client: nothing goes to the network.

const ORIGIN = 'https://ap-creators.github.io';
const URL_ = 'https://project.supabase.co/functions/v1/delete-account';
// What supabase-js adds to a functions.invoke() call with a JSON body.
const CLIENT_HEADERS = ['authorization', 'x-client-info', 'apikey', 'content-type'];

assert.equal(typeof nodeModule.stripTypeScriptTypes, 'function',
  'This test runs the TypeScript source of the function and needs Node 22.13 or newer.');

const source = readFileSync('supabase/functions/delete-account/index.ts', 'utf8').replace(/\r\n/g, '\n');
const script = nodeModule.stripTypeScriptTypes(source).replace(/^import\s[^\n]*\n/gm, '');
assert.doesNotMatch(script, /^\s*import\s/m, 'Unexpected import left in the function source');

function loadHandler({ env, admin }) {
  let handler = null;
  const created = [];
  runInNewContext(script, {
    Response,
    console: { error() {}, log() {}, warn() {} },
    Deno: { serve: (fn) => { handler = fn; }, env: { get: (name) => env[name] } },
    createClient: (...args) => { created.push(args); return admin; },
  });
  assert.equal(typeof handler, 'function', 'The function must register a handler with Deno.serve');
  return { handler, created };
}

// What the person keeps in the storage: a photo of the profile and two photos of an own exercise.
const FILES = {
  'account-avatars': [{ name: 'avatar.jpg', id: 'file-1' }],
  'progress-photos': [{ name: 'front.jpg', id: 'file-9' }],
  'exercise-photos': [{ name: 'squat-1.jpg', id: 'file-2' }, { name: 'squat-2.jpg', id: 'file-3' }],
};

function makeAdmin({ user = { id: 'user-1' }, userError = null, listError = null, removeError = null, deleteError = null } = {}) {
  const calls = [];
  return {
    calls,
    auth: {
      getUser: async (token) => { calls.push(['getUser', token]); return { data: { user }, error: userError }; },
      admin: { deleteUser: async (id) => { calls.push(['deleteUser', id]); return { error: deleteError }; } },
    },
    storage: {
      from: (bucket) => ({
        list: async (prefix) => {
          calls.push(['list', bucket, prefix]);
          if (listError) return { data: null, error: listError };
          return { data: FILES[bucket] ?? [], error: null };
        },
        // removeError: an error for every bucket, or { bucket: error } for some of them.
        remove: async (paths) => { calls.push(['remove', bucket, paths]); return { error: removeError?.message ? removeError : removeError?.[bucket] ?? null }; },
      }),
    },
  };
}

const ENV = { SUPABASE_URL: 'https://project.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key' };

function post({ token = 'user-token', body = { confirm: true } } = {}) {
  const headers = { Origin: ORIGIN, 'Content-Type': 'application/json', apikey: 'anon-test-key', 'X-Client-Info': 'supabase-js-web/2' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(URL_, { method: 'POST', headers, body: JSON.stringify(body) });
}

// The check a browser makes before it shows a cross-origin answer to the page.
function assertReadableFromBrowser(response, label) {
  const allowOrigin = response.headers.get('Access-Control-Allow-Origin');
  assert.ok(allowOrigin === '*' || allowOrigin === ORIGIN,
    `${label}: the answer must carry Access-Control-Allow-Origin, got ${JSON.stringify(allowOrigin)}`);
}

// 1. Preflight: allowed, lists the headers the client sends, and never reaches the deletion.
{
  const admin = makeAdmin();
  const { handler, created } = loadHandler({ env: ENV, admin });
  const response = await handler(new Request(URL_, {
    method: 'OPTIONS',
    headers: {
      Origin: ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'apikey,authorization,content-type,x-client-info',
    },
  }));
  assert.ok(response.ok, `Preflight must get a 2xx answer, got ${response.status}`);
  assertReadableFromBrowser(response, 'Preflight');
  const allowed = (response.headers.get('Access-Control-Allow-Headers') || '').toLowerCase().split(',').map((name) => name.trim());
  for (const name of CLIENT_HEADERS) assert.ok(allowed.includes(name) || allowed.includes('*'), `Preflight must allow the "${name}" header`);
  const methods = response.headers.get('Access-Control-Allow-Methods');
  // POST is allowed by the browser even when the header is absent; a list without POST blocks it.
  if (methods !== null) assert.match(methods, /(^|,\s*)(POST|\*)(\s*,|$)/, 'Access-Control-Allow-Methods must include POST');
  assert.equal(created.length, 0, 'Preflight must not create an admin client');
  assert.deepEqual(admin.calls, [], 'Preflight must not touch the account');
}

// 2. Every answer, errors included, is readable from the browser.
async function run(request, adminOptions, env = ENV) {
  const admin = makeAdmin(adminOptions);
  const { handler } = loadHandler({ env, admin });
  return { response: await handler(request), admin };
}
const deleted = (admin) => admin.calls.some(([name]) => name === 'deleteUser');
const removed = (admin) => admin.calls.some(([name]) => name === 'remove');

{
  const { response, admin } = await run(new Request(URL_, { method: 'GET', headers: { Origin: ORIGIN } }));
  assert.equal(response.status, 405);
  assertReadableFromBrowser(response, 'Wrong method');
  assert.deepEqual(admin.calls, []);
}
{
  const { response, admin } = await run(post({ token: null }));
  assert.equal(response.status, 401);
  assertReadableFromBrowser(response, 'No token');
  assert.deepEqual(await response.json(), { error: 'Unauthorized' });
  assert.deepEqual(admin.calls, []);
}
{
  const { response, admin } = await run(post({ body: {} }));
  assert.equal(response.status, 400);
  assertReadableFromBrowser(response, 'No confirmation');
  assert.deepEqual(await response.json(), { error: 'Deletion confirmation required' });
  assert.deepEqual(admin.calls, [], 'Nothing is deleted without the confirmation');
}
{
  const { response, admin } = await run(post(), {}, {});
  assert.equal(response.status, 500);
  assertReadableFromBrowser(response, 'Server not configured');
  assert.deepEqual(admin.calls, []);
}
{
  const { response, admin } = await run(post(), { user: null, userError: { message: 'invalid JWT' } });
  assert.equal(response.status, 401);
  assertReadableFromBrowser(response, 'Invalid token');
  assert.ok(!deleted(admin) && !removed(admin), 'An invalid token must not delete anything');
}
{
  const { response, admin } = await run(post(), { listError: { message: 'storage is down' } });
  assert.equal(response.status, 500);
  assertReadableFromBrowser(response, 'Storage failure');
  assert.deepEqual(await response.json(), { error: 'Unable to delete account storage' });
  assert.ok(!deleted(admin) && !removed(admin), 'The user and the files stay when the files could not be listed');
}
// Issue #313: the server may refuse to delete the user. The files must be where they were:
// the person stays in the app and still has the photos, the videos and the covers.
{
  const { response, admin } = await run(post(), { deleteError: { message: 'auth is down' } });
  assert.equal(response.status, 500);
  assertReadableFromBrowser(response, 'Auth failure');
  assert.deepEqual(await response.json(), { error: 'Unable to delete account' });
  assert.ok(deleted(admin), 'The deletion of the user was tried');
  assert.ok(!removed(admin), 'No file is removed when the account could not be deleted');
}
// The account is gone and a bucket fails: the answer is still a success (the app must leave to
// the sign-in screen), and the other buckets are cleaned all the same.
{
  const { response, admin } = await run(post(), { removeError: { 'account-avatars': { message: 'storage is down' } } });
  assert.equal(response.status, 200);
  assertReadableFromBrowser(response, 'Storage failure after the deletion');
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(admin.calls.filter(([name]) => name === 'remove').map(([, bucket]) => bucket), ['account-avatars', 'exercise-photos', 'progress-photos']);
}

// 3. The deletion itself: the files of the token's owner are listed, the user is deleted, and
// only then the files are removed, the photos of own exercises among them.
{
  const { response, admin } = await run(post({ token: 'user-token' }));
  assert.equal(response.status, 200);
  assertReadableFromBrowser(response, 'Success');
  assert.match(response.headers.get('Content-Type') || '', /application\/json/);
  assert.deepEqual(await response.json(), { ok: true });
  // The list of removed paths is built inside the function's own context: compare by value.
  assert.deepEqual(JSON.parse(JSON.stringify(admin.calls)), [
    ['getUser', 'user-token'],
    ['list', 'account-avatars', 'user-1'],
    ['list', 'exercise-photos', 'user-1'],
    ['list', 'exercise-videos', 'user-1'],
    ['list', 'program-covers', 'user-1'],
    ['list', 'progress-photos', 'user-1'],
    ['deleteUser', 'user-1'],
    ['remove', 'account-avatars', ['user-1/avatar.jpg']],
    ['remove', 'exercise-photos', ['user-1/squat-1.jpg', 'user-1/squat-2.jpg']],
    // #204: the progress photos go with the account.
    ['remove', 'progress-photos', ['user-1/front.jpg']],
  ]);
}

// The app still calls this function by the same name and with the confirmation.
const account = readFileSync('src/components/AccountScreen.jsx', 'utf8');
assert.match(account, /supabase\.functions\.invoke\('delete-account',\s*\{\s*body:\s*\{\s*confirm:\s*true\s*\}\s*\}\)/);

// Every bucket the app keeps a person's files in is cleaned with the account (#313: the photos
// of own exercises were not). The buckets are read from the sources of the app, so a new one
// cannot be forgotten here.
const functionBuckets = JSON.parse(source.match(/const USER_STORAGE_BUCKETS = (\[[^\]]*\]);/)[1]);
const appBuckets = new Set();
for (const entry of readdirSync('src', { recursive: true })) {
  if (!/\.(js|jsx)$/.test(entry)) continue;
  const text = readFileSync(`src/${entry}`, 'utf8');
  for (const [, bucket] of text.matchAll(/BUCKET\s*=\s*'([a-z0-9-]+)'/g)) appBuckets.add(bucket);
  for (const [, bucket] of text.matchAll(/storage\s*\.from\('([a-z0-9-]+)'\)/g)) appBuckets.add(bucket);
}
assert.deepEqual([...appBuckets].sort(), ['account-avatars', 'exercise-photos', 'exercise-videos', 'program-covers', 'progress-photos'],
  'The app has a new storage bucket: add it to USER_STORAGE_BUCKETS of delete-account and to this list');
assert.deepEqual([...functionBuckets].sort(), [...appBuckets].sort(), 'delete-account cleans every bucket of the app');

console.log('delete-account answers the CORS preflight, deletes the account before its files and sends CORS headers on every response.');
