// Issue #207, step 1: without a connection the app opens for the person the phone remembers and
// shows what the server answered the last time. Checked on the real Supabase client, with the
// network and the phone's storage played by this file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { createConnection } from '../src/lib/connection.js';
import { createMemoryReadStore, createOfflineReadFetch, personOfToken } from '../src/lib/offlineReads.js';
import { answerSessionWithoutWaiting, needsRenewal, readStoredSessionFrom } from '../src/lib/offlineSession.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const realWarn = console.warn;
const realError = console.error;
console.warn = () => {};
console.error = () => {};

const PROJECT = 'https://project.supabase.co';
const APP_KEY = 'sb_publishable_test';
const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const tokenOf = (userId, expiresAt) => `${base64url({ alg: 'HS256' })}.${base64url({ sub: userId, exp: expiresAt, name: 'Анна' })}.signature`;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const sessionOf = (userId, lifeSeconds) => ({
  access_token: tokenOf(userId, nowSeconds() + lifeSeconds), refresh_token: `refresh-${userId}`, token_type: 'bearer',
  expires_in: 3600, expires_at: nowSeconds() + lifeSeconds, user: { id: userId, email: `${userId}@example.com` },
});

function phoneStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => { items.set(key, String(value)); }, removeItem: (key) => { items.delete(key); } };
}

// The server and the network between it and the phone.
function network() {
  const state = { up: true, hangMs: 0, requests: [], programs: [{ id: 'p1', name: 'Фулбоди' }] };
  const lost = () => new TypeError('Failed to fetch');
  state.fetch = async (input, init = {}) => {
    const url = new URL(String(input?.url ?? input));
    const method = (init.method ?? 'GET').toUpperCase();
    const bearer = new Headers(init.headers ?? {}).get('authorization') ?? '';
    state.requests.push({ method, path: url.pathname, bearer, up: state.up });
    if (state.hangMs) await new Promise((resolve) => setTimeout(resolve, state.hangMs));
    if (!state.up) throw lost();
    if (url.pathname === '/auth/v1/token') {
      const { refresh_token: refreshToken } = JSON.parse(init.body);
      return Response.json(sessionOf(refreshToken.replace('refresh-', ''), 3600));
    }
    // To a stranger the server gives nothing: the rows belong to a person.
    const known = personOfToken(bearer.replace(/^Bearer\s+/i, ''));
    if (url.pathname === '/rest/v1/programs' && method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': `0-0/${known ? state.programs.length : 0}` } });
    if (url.pathname === '/rest/v1/programs' && method === 'GET') return Response.json(known ? state.programs : [], { headers: { 'content-range': `0-${state.programs.length - 1}/*` } });
    if (url.pathname === '/rest/v1/programs') return new Response(null, { status: 201 });
    if (url.pathname === '/rest/v1/rpc/get_my_subscription') return Response.json({ plan_code: known ? 'pro' : null });
    if (url.pathname === '/rest/v1/rpc/start_workout') return Response.json('session-1');
    return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
  };
  return state;
}

// One opening of the app. `storage` and `store` are the phone's: they outlive an opening.
let phones = 0;
function phone({ session, net = network(), online = true, person = null, storage = phoneStorage(), store = createMemoryReadStore() } = {}) {
  phones += 1;
  const project = PROJECT.replace('project', `project${phones}`);
  const storageKey = 'sb-project-auth-token';
  if (session) storage.setItem(storageKey, JSON.stringify(session));
  const connection = createConnection({ online: () => online, visible: () => true, setTimer: () => 0, clearTimer: () => {} });
  let knownPerson = person;
  const fetch = createOfflineReadFetch(net.fetch, { store, connection, knownPerson: () => knownPerson });
  const supabase = answerSessionWithoutWaiting(createClient(project, APP_KEY, {
    auth: { storage, storageKey, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch },
  }), { connection, storage });
  return { supabase, net, connection, store, storage, storageKey, setPerson: (value) => { knownPerson = value; } };
}

const within = async (milliseconds, work, what) => {
  const startedAt = Date.now();
  const result = await work;
  assert.ok(Date.now() - startedAt < milliseconds, `${what}: took ${Date.now() - startedAt} ms`);
  return result;
};
const restRequests = (net) => net.requests.filter((request) => request.path.startsWith('/rest/'));

// --- Who a request is made for ---
assert.equal(personOfToken(tokenOf('user-1', 0)), 'user-1', 'The name in the token is Cyrillic: the person is still read');
assert.equal(personOfToken(APP_KEY), null, "The app's own key names nobody");
assert.equal(personOfToken(''), null);
assert.equal(needsRenewal(sessionOf('u', 3600)), false);
assert.equal(needsRenewal(sessionOf('u', 60)), true, 'auth-js renews a token in its last minute and a half before using it');
assert.equal(needsRenewal(null), false);
assert.equal(readStoredSessionFrom(phoneStorage({ key: 'not json' }), 'key'), null);
assert.equal(readStoredSessionFrom(phoneStorage({ key: JSON.stringify({ access_token: 'a' }) }), 'key'), null, 'A record without a person is no session');

// --- With a connection every answer of the server is kept; without one it comes back ---
{
  const { supabase, net, connection, store } = phone({ session: sessionOf('user-1', 3600) });
  const first = await supabase.from('programs').select('*');
  assert.deepEqual(first.data, [{ id: 'p1', name: 'Фулбоди' }]);
  assert.equal((await supabase.from('programs').select('id', { count: 'exact', head: true })).count, 1);
  assert.deepEqual((await supabase.rpc('get_my_subscription')).data, { plan_code: 'pro' });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(store.size, 3, 'The list, the count and the reading function are three kept answers');
  assert.equal(connection.reachable, true);

  net.up = false;
  net.programs = [{ id: 'p2', name: 'Новая' }];
  const kept = await supabase.from('programs').select('*');
  assert.deepEqual(kept.data, [{ id: 'p1', name: 'Фулбоди' }], 'Without a connection the list is the one seen before');
  assert.equal(kept.error, null);
  assert.equal(connection.reachable, false, 'The lost request is how the app learns there is no connection');
  const before = net.requests.length;
  assert.equal((await supabase.from('programs').select('id', { count: 'exact', head: true })).count, 1, 'A count is kept with its header');
  assert.deepEqual((await supabase.rpc('get_my_subscription')).data, { plan_code: 'pro' });
  assert.equal(net.requests.length, before, 'Known to be without a connection, a kept answer is given without a request');

  const single = await within(1000, supabase.from('programs').select('*').eq('id', 'p1').single(), 'A question never asked before');
  assert.equal(single.data, null, 'It has no kept answer');
  assert.match(single.error.message, /Failed to fetch/, 'It fails as a lost connection, which the screens already explain');
  assert.equal(net.requests.length, before, 'and at once: supabase-js would repeat a thrown reading for seven seconds');

  const write = await supabase.from('programs').insert({ name: 'Без сети' });
  assert.match(write.error.message, /Failed to fetch/, 'A change is not kept for later in step 1');
  const started = await supabase.rpc('start_workout', { p_scheduled_workout_id: 'w1' });
  assert.match(started.error.message, /Failed to fetch/, 'A function that changes data is never answered from the phone');

  // The connection is back: the server is asked again and its newer answer replaces the kept one.
  net.up = true;
  connection.setProbe(async () => true);
  assert.equal(await connection.look(), true);
  assert.deepEqual((await supabase.from('programs').select('*')).data, [{ id: 'p2', name: 'Новая' }]);
  await new Promise((resolve) => setTimeout(resolve, 20));
  net.up = false;
  assert.deepEqual((await supabase.from('programs').select('*')).data, [{ id: 'p2', name: 'Новая' }], 'The kept answer follows the server');
}

// The phone of a person who used the app with a connection an hour and more ago.
async function usedPhone() {
  const storage = phoneStorage();
  const store = createMemoryReadStore();
  const earlier = phone({ session: sessionOf('user-1', 3600), storage, store });
  assert.deepEqual((await earlier.supabase.from('programs').select('*')).data, [{ id: 'p1', name: 'Фулбоди' }]);
  await new Promise((resolve) => setTimeout(resolve, 20));
  return { storage, store };
}

// --- The app opened after more than an hour, the phone knows it is without a connection ---
{
  const net = network();
  net.up = false;
  const { supabase, connection } = phone({ ...(await usedPhone()), session: sessionOf('user-1', -600), net, online: false, person: 'user-1' });

  const answer = await within(1000, supabase.auth.getSession(), 'The session question without a connection');
  assert.equal(answer.data.session, null);
  assert.equal(answer.error.name, 'AuthRetryableFetchError', 'The answer auth-js itself gives to a renewal lost to the network: no sign-out');

  const kept = await within(1000, supabase.from('programs').select('*'), 'A list without a connection and with an old token');
  assert.deepEqual(kept.data, [{ id: 'p1', name: 'Фулбоди' }], 'The person the phone remembers sees their kept list');
  assert.equal(restRequests(net).length, 0, "Nothing is sent with the app's key: the server would answer as to a stranger");
  const unseen = await within(1000, supabase.from('programs').select('id').eq('id', 'p9'), 'A list never asked for');
  assert.match(unseen.error.message, /Failed to fetch/);

  const write = await within(1000, supabase.from('programs').insert({ name: 'Без сети' }), 'A change without a connection');
  assert.match(write.error.message, /Failed to fetch/);
  assert.equal(restRequests(net).length, 0);

  // Back with a connection: the token is renewed and the server answers for the person.
  net.up = true;
  net.programs = [{ id: 'p2', name: 'Новая' }];
  connection.setProbe(async () => true);
  await connection.look();
  const fresh = await supabase.from('programs').select('*');
  assert.deepEqual(fresh.data, [{ id: 'p2', name: 'Новая' }]);
  assert.equal(personOfToken(restRequests(net).at(-1).bearer.replace('Bearer ', '')), 'user-1', 'The request carries the renewed token of the person');
}

// --- The phone says it has a network, but nothing comes through it ---
{
  const net = network();
  net.up = false;
  net.hangMs = 150;
  const { supabase, connection } = phone({ ...(await usedPhone()), session: sessionOf('user-1', -600), net, online: true, person: 'user-1' });
  assert.equal(connection.reachable, true);
  const kept = await within(3000, supabase.from('programs').select('*'), 'The first lost request ends the wait for the session');
  assert.deepEqual(kept.data, [{ id: 'p1', name: 'Фулбоди' }], 'auth-js would go on trying for half a minute; the list is shown without waiting for it');
  assert.equal(connection.reachable, false);
  assert.equal(restRequests(net).length, 0);
}

// --- Kept answers belong to one person ---
{
  const net = network();
  const { supabase, store, setPerson } = phone({ session: sessionOf('user-1', 3600), net });
  await supabase.from('programs').select('*');
  await new Promise((resolve) => setTimeout(resolve, 20));
  net.up = false;
  const other = phone({ session: sessionOf('user-2', 3600), net });
  // The same store on the same phone, another person signed in.
  const fetch = createOfflineReadFetch(net.fetch, { store, connection: other.connection, knownPerson: () => null });
  const response = await fetch(`${PROJECT}/rest/v1/programs?select=*`, { headers: { authorization: `Bearer ${tokenOf('user-2', nowSeconds() + 3600)}`, accept: 'application/json' } }).catch((error) => error);
  assert.ok(response instanceof TypeError, 'Another person never gets the answers kept for the first');
  setPerson(null);
  await store.clear();
  assert.equal(store.size, 0, 'Signing out leaves nothing of the person on the phone');
}

// --- A request the screen itself gave up on says nothing about the connection ---
{
  const connection = createConnection({ online: () => true, setTimer: () => 0, clearTimer: () => {} });
  const controller = new AbortController();
  const fetch = createOfflineReadFetch(async () => { throw new DOMException('Aborted', 'AbortError'); }, { store: createMemoryReadStore(), connection });
  controller.abort();
  await assert.rejects(fetch(`${PROJECT}/rest/v1/programs?select=*`, { signal: controller.signal, headers: { authorization: `Bearer ${tokenOf('user-1', nowSeconds() + 3600)}` } }));
  assert.equal(connection.reachable, true);
  await assert.rejects(fetch(`${PROJECT}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', body: '{}' }));
  assert.equal(connection.reachable, false, 'A request that ran out of time counts as a lost connection');
}

// --- The connection is looked at again by itself ---
{
  const timers = [];
  let answers = false;
  let asked = 0;
  let seen = true;
  const connection = createConnection({ online: () => true, visible: () => seen, setTimer: (work, ms) => { timers.push({ work, ms }); return timers.length; }, clearTimer: () => {} });
  const changes = [];
  connection.subscribe(() => changes.push(connection.offline));
  connection.setProbe(async () => { asked += 1; return answers; });
  assert.equal(connection.offline, false);
  connection.lost();
  connection.lost();
  assert.deepEqual(changes, [true], 'Told once, however many requests were lost');
  assert.equal(timers.at(-1).ms, 2000, 'One lost request may be an accident: the first look comes soon');
  await timers.at(-1).work();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(asked, 1);
  assert.equal(timers.at(-1).ms, 15000, 'Then every quarter of a minute');
  seen = false;
  assert.equal(await connection.look(), false);
  assert.equal(asked, 1, 'A phone in the pocket asks nothing');
  seen = true;
  answers = true;
  assert.equal(await connection.look(), true);
  assert.deepEqual(changes, [true, false]);
  // Open on the stored session: kept data stays on screen until the server confirms the person.
  connection.setStale(true);
  assert.equal(connection.offline, true);
  assert.equal(connection.reachable, true);
  connection.setStale(false);
  assert.equal(connection.offline, false);
}

// --- The app is wired to all of it ---
const client = read('src/lib/supabase.js');
assert.match(client, /createOfflineReadFetch\(reportingFetch, \{ store: keptReads, connection, knownPerson: \(\) => offlinePerson \}\)/, 'Kept answers stand outside the retries and the routes: they see a request as the app made it');
assert.match(client, /fetch: offlineReadFetch/);
assert.match(client, /answerSessionWithoutWaiting\(/);
assert.match(client, /connection\.setProbe\(isSupabaseReachable\)/);

const app = read('src/App.jsx');
assert.match(app, /if \(unreachable && stored\) \{[\s\S]*?setOfflinePerson\(stored\.user\.id\);[\s\S]*?connection\.setStale\(true\);[\s\S]*?setSession\(stored\);/, 'A remembered person is let in without a connection');
assert.match(app, /if \(!nextSession\) \{[\s\S]*?void forgetKeptReads\(\);/, 'Signing out clears the kept answers');
assert.match(app, /if \(offlineChanged && !offline\) \{\s+setReconnectKey\(\(value\) => value \+ 1\);\s+if \(BOTTOM_NAV_SCREENS\.includes\(activeScreen\)\) setPullRefreshKey/, 'The screens load again when the connection is back');
assert.equal(app.match(/\}, \[userId(?:, profile\?\.plan_code)?, reconnectKey\]\);/g)?.length, 3, 'So do the profile, the plan and the numbers of the day');
assert.match(app, /<OfflineNotice \/>/);
assert.match(read('src/components/OfflineNotice.jsx'), /useOffline\(\)[\s\S]*?if \(!offline\) return null;[\s\S]*?Нет сети/);
// The notice: caption-size words and a cloud without a plate, taking no taps; root tabs without a top bar make room for it.
const appCss = read('src/styles/app.css');
const noticeCss = appCss.slice(appCss.indexOf('/* «Нет сети» (#207)'), appCss.indexOf('}', appCss.indexOf('body:has(.offline-notice)')) + 1);
assert.ok(noticeCss.includes('.offline-notice{') && noticeCss.includes('.offline-notice-icon{'), 'the rules of «Нет сети» are in the sheet of the app');
assert.doesNotMatch(read('src/components/OfflineNotice.jsx'), /\.css'/, 'the notice imports no sheet: src/styles/index.js is the list');
assert.match(noticeCss, /\.offline-notice\{[^}]*position:fixed;[^}]*height:18px;[^}]*color:var\(--ink\);[^}]*font-size:var\(--text-caption\);[^}]*pointer-events:none;/);
assert.doesNotMatch(noticeCss.match(/\.offline-notice\{[^}]*\}/)[0], /background|border/, '«Нет сети» has no plate');
assert.match(noticeCss, /body:has\(\.offline-notice\):has\(\.app-bottom-nav\):not\(:has\(:is\(\.appbar,[^)]*\.workout-session-header\)\)\) :is\(\.exercise-phone,\.statistics-phone,\.nutrition-screen,\.sportpit-screen\)\{\s*margin-top:16px;/);
// The same top bars as the «new version» icon knows: a bar added there is added here.
const bars = (css) => css.match(/:not\(:has\(:is\(([^)]*)\)\)\)/)?.[1];
assert.equal(bars(noticeCss), bars(appCss.slice(0, appCss.indexOf('/* «Нет сети» (#207)'))), '«Нет сети» and the «new version» icon list the same top bars');

// The stands of the tester stand in for lib/supabase.js and must have its shape.
for (const stand of ['tests/ui/app-supabase-stub.js', 'tests/ui/journeys-supabase.js'])
  for (const name of ['readStoredSession', 'setOfflinePerson', 'forgetKeptReads']) assert.match(read(stand), new RegExp(`export const ${name} = `), `${stand}: ${name}`);

console.warn = realWarn;
console.error = realError;
console.log('Offline reads contracts passed.');
// auth-js may still be counting out its tries for a token: the checks are done.
process.exit(0);
