// Issue #213: a screen that fails to render shows «Что-то пошло не так» instead of a white
// screen, and the error reaches the developer without personal data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ERROR_QUEUE_KEY, buildErrorReport, createErrorReporter, describeConsoleError, describeDevice, describeFailedRequest, installErrorReporting, isNoise, reportError, reportFailedRequest, scrubPersonalData, setErrorScreen } from '../src/lib/errorReports.js';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// --- Personal data never leaves the phone.
const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
assert.equal(scrubPersonalData('User anna.k+gym@mail.example.com not found'), 'User [email] not found');
assert.equal(scrubPersonalData(`Bearer ${jwt} expired`), 'Bearer [token] expired');
assert.equal(scrubPersonalData('row 3f2b8c1e-9a4d-4e1f-8b7a-0123456789ab is locked'), 'row [id] is locked');
assert.equal(scrubPersonalData('key sb_publishable_abcdefghijklmnopqrstuvwxyz012345 refused'), 'key [token] refused');
assert.equal(scrubPersonalData('call +7 (916) 123-45-67 now'), 'call [number] now');
// The query and the fragment of an address go, its file, line and column stay.
assert.equal(scrubPersonalData('at open (https://ap-creators.github.io/gym-app/?program_share=abc123#access_token=zzz)'), 'at open (https://ap-creators.github.io/gym-app/)');
assert.equal(scrubPersonalData('at render (http://localhost:5173/src/App.jsx?t=1766000000000:120:14)'), 'at render (http://localhost:5173/src/App.jsx:120:14)');
const frame = '    at HomeScreen (https://ap-creators.github.io/gym-app/assets/index-DkJ3h2a1.js:412:20514)';
assert.equal(scrubPersonalData(frame), frame, 'an ordinary stack frame is untouched');
assert.equal(scrubPersonalData(null), '');

// --- A report: what, where, on what; never who.
const failure = new TypeError("Cannot read properties of undefined (reading 'sets')");
failure.stack = `TypeError: Cannot read properties of undefined (reading 'sets')\n${frame}\n    at mail anna@example.com`;
const report = buildErrorReport(failure, { source: 'render', screen: 'workout-session', build: 'a'.repeat(40), componentStack: '\n    at WorkoutSessionScreen\n    at App', device: { user_agent: 'UA', viewport: '375x667@2', standalone: true, language: 'ru-RU', online: true }, now: Date.UTC(2026, 11, 18, 9, 30) });
assert.deepEqual(Object.keys(report).sort(), ['build', 'component_stack', 'language', 'message', 'occurred_at', 'online', 'screen', 'source', 'stack', 'standalone', 'user_agent', 'viewport'], 'no account and no page address among the fields');
assert.equal(report.message, "TypeError: Cannot read properties of undefined (reading 'sets')");
assert.equal(report.occurred_at, '2026-12-18T09:30:00.000Z');
assert.equal(report.screen, 'workout-session');
assert.equal(report.build, 'a'.repeat(40), 'the build is the commit and is not cleaned away as a token');
assert.match(report.stack, /index-DkJ3h2a1\.js:412:20514/);
assert.doesNotMatch(report.stack, /anna@example\.com/);
assert.equal(report.component_stack, 'at WorkoutSessionScreen\n    at App');
// Long texts are cut, and what was thrown need not be an Error.
assert.equal(buildErrorReport(new Error('word '.repeat(400))).message.length, 500);
assert.equal(buildErrorReport(Object.assign(new Error('boom'), { stack: 'y '.repeat(5000) })).stack.length, 4000);
assert.equal(buildErrorReport('plain text').message, 'plain text');
assert.equal(buildErrorReport(undefined).message, 'Unknown error');
const databaseError = buildErrorReport({ message: 'duplicate key', code: '23505', details: 'Key (email)=(anna@example.com) already exists.' }, { source: 'unhandledrejection' });
assert.equal(databaseError.message, 'duplicate key');
assert.doesNotMatch(JSON.stringify(databaseError), /anna|details/, 'the details of a database error can quote a row and are not sent');
assert.equal(buildErrorReport({ code: 'PGRST301' }).message, 'code PGRST301');

// --- The device, without anything that names its owner.
const device = describeDevice({ navigator: { userAgent: 'Mozilla/5.0 (iPhone)', language: 'ru-RU', onLine: false, standalone: true }, innerWidth: 390, innerHeight: 844, devicePixelRatio: 3 });
assert.deepEqual(device, { user_agent: 'Mozilla/5.0 (iPhone)', viewport: '390x844@3', standalone: true, language: 'ru-RU', online: false });
assert.equal(describeDevice({ innerWidth: 375, innerHeight: 667, devicePixelRatio: 2.0000000298023224 }).viewport, '375x667@2');
assert.deepEqual(describeDevice({}), { user_agent: null, viewport: null, standalone: false, language: null, online: true });

// --- A lost connection and a cross-origin «Script error.» are not errors of the app.
for (const message of ['Script error.', 'TypeError: Failed to fetch', 'Load failed', 'Unable to load home calendar: TypeError: Load failed', 'ResizeObserver loop limit exceeded', 'NetworkError when attempting to fetch resource.', 'AbortError: The user aborted a request.', 'Unable to save: RequestDeadlineError: Нет связи с сервером. Проверьте интернет и повторите.']) {
  assert.ok(isNoise({ message }), message);
}
assert.ok(!isNoise({ message: 'TypeError: x is not a function' }));

// --- A request the server refused: what the server said, without the query and without `details`.
const refusal = JSON.stringify({ code: 'P0001', message: 'Future workout cannot be started', details: 'Key (user_id)=(anna@example.com)', hint: null });
assert.equal(describeFailedRequest({ method: 'post', url: 'https://project.supabase.co/rest/v1/rpc/start_workout', status: 400, body: refusal }), 'POST /rest/v1/rpc/start_workout → 400 P0001: Future workout cannot be started');
assert.equal(describeFailedRequest({ url: 'https://project.supabase.co/rest/v1/performed_sets?id=eq.3f2b8c1e-9a4d-4e1f-8b7a-0123456789ab&select=*', status: 403, body: '{"code":"42501","message":"permission denied for table performed_sets"}' }), 'GET /rest/v1/performed_sets → 403 42501: permission denied for table performed_sets');
assert.equal(describeFailedRequest({ method: 'POST', url: 'https://project.supabase.co/rest/v1/rpc/missing', status: 404, body: '<html>gateway</html>' }), 'POST /rest/v1/rpc/missing → 404');
assert.equal(describeFailedRequest({ method: 'POST', url: 'https://project.supabase.co/storage/v1/object/exercise-photos/3f2b8c1e-9a4d-4e1f-8b7a-0123456789ab/Анна у зеркала.jpg', status: 413, body: '{"statusCode":"413","error":"Payload too large","message":"The object exceeded the maximum allowed size"}' }), 'POST /storage/v1/object/exercise-photos/… → 413: The object exceeded the maximum allowed size');
// A wrong password, an expired session, «no such row», a page past the end and the report itself are not told.
for (const quiet of [
  { url: 'https://project.supabase.co/auth/v1/token?grant_type=password', status: 400, method: 'POST' },
  { url: 'https://project.supabase.co/rest/v1/profiles', status: 401 },
  { url: 'https://project.supabase.co/rest/v1/profiles', status: 406 },
  { url: 'https://project.supabase.co/rest/v1/exercises', status: 416 },
  { url: 'https://project.supabase.co/rest/v1/rpc/report_client_error', status: 404, method: 'POST' },
  { url: 'https://project.supabase.co/rest/v1/profiles', status: 200 },
]) assert.equal(describeFailedRequest(quiet), null, `${quiet.url} ${quiet.status}`);

// --- What the app wrote with console.error about a failure it handled.
assert.deepEqual(describeConsoleError(['Unable to load home calendar:', new TypeError('rows.map is not a function')]).message, 'Unable to load home calendar: TypeError: rows.map is not a function');
assert.match(describeConsoleError(['Unable to share app:', Object.assign(new Error('denied'), { stack: 'Error: denied\n    at share (index.js:1:2)' })]).stack, /at share/);
assert.equal(describeConsoleError(['Unable to refresh current screen:']).message, 'Unable to refresh current screen:');
assert.equal(describeConsoleError([{ unrelated: true }, 42]), null);
// The refusal of the server was told by the request; its `details` never travel.
assert.equal(describeConsoleError(['Unable to save a results v2 set:', { message: 'duplicate key', code: '23505', details: 'Key (email)=(anna@example.com)', hint: null }]), null);

// --- The reporter: once per error, kept on the phone until the server takes it.
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: (key) => data.delete(key), data };
}
{
  const sent = [];
  const storage = memoryStorage();
  const reporter = createErrorReporter({ send: async (item) => { sent.push(item); return true; }, storage, build: 'build-1' });
  reporter.setScreen('home');
  assert.equal(reporter.report(new Error('first')), true);
  assert.equal(reporter.report(new Error('first')), true, 'another place of the code is another error');
  const same = new Error('again');
  assert.equal(reporter.report(same), true);
  assert.equal(reporter.report(same), false, 'a screen that throws on every render is reported once');
  assert.equal(reporter.report(new TypeError('Failed to fetch')), false);
  await tick(); await tick(); await tick();
  assert.equal(sent.length, 3);
  assert.deepEqual([sent[0].screen, sent[0].build, sent[0].source], ['home', 'build-1', 'error']);
  assert.equal(storage.data.has(ERROR_QUEUE_KEY), false, 'taken reports leave the phone');
}
{
  // Without a connection the report waits, also across a restart of the app.
  const storage = memoryStorage();
  let online = false, accept = false, clock = Date.UTC(2026, 11, 18);
  const sent = [];
  const options = { send: async (item) => { if (!accept) throw new Error('no route'); sent.push(item); return true; }, storage, now: () => clock, isOnline: () => online };
  const first = createErrorReporter(options);
  first.report(new Error('in the gym'));
  await tick();
  assert.equal(JSON.parse(storage.data.get(ERROR_QUEUE_KEY)).length, 1);
  online = true;
  await first.flush();
  assert.equal(sent.length, 0, 'a failed sending keeps the report');
  assert.equal(JSON.parse(storage.data.get(ERROR_QUEUE_KEY)).length, 1);
  accept = true;
  await createErrorReporter(options).flush();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message, 'in the gym');
  assert.equal(storage.data.has(ERROR_QUEUE_KEY), false);
  // A report older than a week is dropped instead of being sent.
  accept = false;
  first.report(new Error('stale'));
  await tick();
  clock += 8 * 24 * 60 * 60 * 1000;
  accept = true;
  await first.flush();
  assert.equal(sent.length, 1);
  assert.equal(storage.data.has(ERROR_QUEUE_KEY), false);
}
{
  // The phone keeps ten reports at most and one start tells ten at most.
  const storage = memoryStorage();
  const reporter = createErrorReporter({ send: async () => false, storage });
  const results = Array.from({ length: 14 }, (_, index) => reporter.report(new Error(`error ${index}`)));
  assert.equal(results.filter(Boolean).length, 10);
  await tick();
  assert.equal(JSON.parse(storage.data.get(ERROR_QUEUE_KEY)).length, 10);
}
{
  // A local build has no sender and keeps nothing; a broken storage or sender never throws.
  const storage = memoryStorage();
  assert.equal(createErrorReporter({ send: null, storage }).report(new Error('dev')), false);
  assert.equal(storage.data.size, 0);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('denied'); } };
  const reporter = createErrorReporter({ send: () => { throw new Error('sync failure'); }, storage: broken, device: () => { throw new Error('no window'); } });
  assert.equal(reporter.report(new Error('x')), false);
  const quiet = createErrorReporter({ send: () => { throw new Error('sync failure'); }, storage: broken });
  assert.equal(quiet.report(new Error('y')), true);
  await quiet.flush();
}
{
  // Errors outside React come through the two window events.
  const listeners = {};
  const target = { addEventListener: (type, handler) => { listeners[type] = handler; }, navigator: { userAgent: 'UA', onLine: true }, innerWidth: 375, innerHeight: 667 };
  const sent = [];
  assert.equal(reportError(new Error('before install')), false);
  const written = [];
  const log = { error: (...args) => { written.push(args); } };
  // Before the reporter is installed a refused request is simply passed on.
  reportFailedRequest('https://project.supabase.co/rest/v1/rpc/x', { method: 'POST' }, new Response('{}', { status: 400 }));
  installErrorReporting({ target, console: log, storage: memoryStorage(), build: 'build-2', send: async (item) => { sent.push(item); return true; } });
  setErrorScreen('statistics');
  assert.deepEqual(Object.keys(listeners).sort(), ['error', 'online', 'unhandledrejection']);
  listeners.error({ error: new Error('in a handler'), message: 'Uncaught Error: in a handler' });
  listeners.error({ error: null, message: '' });
  listeners.unhandledrejection({ reason: { message: 'rejected', code: '42501' } });
  reportError(new Error('render'), { source: 'render', componentStack: 'at Screen' });
  await tick(); await tick(); await tick();
  assert.deepEqual(sent.map((item) => [item.source, item.message, item.screen]), [['error', 'in a handler', 'statistics'], ['unhandledrejection', 'rejected', 'statistics'], ['render', 'render', 'statistics']]);
  assert.equal(sent[2].component_stack, 'at Screen');
  assert.equal(sent[0].viewport, '375x667@1');

  // console.error still writes to the console, and the failure is reported once.
  sent.length = 0;
  log.error('Unable to load home calendar:', new TypeError('rows.map is not a function'));
  log.error('Unable to load home calendar:', new TypeError('Failed to fetch'));
  assert.equal(written.length, 2, 'the console keeps every line');
  // The answer of the server reaches the app whole, and its refusal is reported.
  const response = new Response(refusal, { status: 400 });
  reportFailedRequest('https://project.supabase.co/rest/v1/rpc/start_workout?debug=1', { method: 'POST' }, response);
  reportFailedRequest('https://project.supabase.co/rest/v1/profiles', {}, new Response('[]', { status: 200 }));
  reportFailedRequest('https://project.supabase.co/auth/v1/token', { method: 'POST' }, new Response('{"error":"invalid_grant"}', { status: 400 }));
  reportFailedRequest(null, null, null);
  await tick(); await tick(); await tick(); await tick();
  assert.equal(await response.text(), refusal, 'the app still reads the answer');
  assert.deepEqual(sent.map((item) => [item.source, item.message]), [
    ['console', 'Unable to load home calendar: TypeError: rows.map is not a function'],
    ['request', 'POST /rest/v1/rpc/start_workout → 400 P0001: Future workout cannot be started'],
  ]);
}

// --- The screen and its wiring.
const boundary = read('src/components/AppErrorBoundary.jsx');
// The sheet of a screen holds many features (issue #210): the rules whose selector names this one,
// as they are written, a rule inside @media with its @media.
function rulesOf(sheet, feature) {
  const text = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
  const found = [];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf('{', index);
    if (open < 0) break;
    let depth = 1;
    let close = open + 1;
    for (; close < text.length && depth; close += 1) {
      if (text[close] === '{') depth += 1;
      else if (text[close] === '}') depth -= 1;
    }
    const prelude = text.slice(index, open).trim();
    const start = open - text.slice(index, open).trimStart().length;
    if (/^@(media|supports)/.test(prelude)) {
      const inner = rulesOf(text.slice(open + 1, close - 1), feature);
      if (inner) found.push(`${text.slice(start, open + 1)}\n${inner}\n}`);
    } else if (feature.test(prelude)) found.push(text.slice(start, close));
    index = close;
  }
  return found.join('\n');
}
const css = rulesOf(read('src/styles/app.css'), /\.app-error-/);
assert.equal([...css.matchAll(/\{/g)].length, 6, 'the six rules of the error screen');
const main = read('src/main.jsx');
const app = read('src/App.jsx');
assert.match(boundary, /static getDerivedStateFromError\(\)/);
assert.match(boundary, /componentDidCatch\(error, info\) \{\s*reportError\(error, \{ source: 'render', componentStack: info\?\.componentStack \}\);/);
assert.match(boundary, /<main className="app-error-screen" role="alert">/);
assert.match(boundary, /<h1>Что-то пошло не так<\/h1>/);
assert.match(boundary, /<button type="button" className="app-error-reload" onClick=\{\(\) => window\.location\.reload\(\)\}>Перезагрузить<\/button>/);
assert.match(boundary, /previous\.resetKey !== this\.props\.resetKey\) this\.setState\(\{ failed: false \}\)/, 'another screen opens instead of the message');
// The whole app and each screen: under a root tab the bottom navigation stays.
assert.match(main, /<AppErrorBoundary>\s*<App \/>\s*<\/AppErrorBoundary>/);
assert.match(app, /<AppErrorBoundary resetKey=\{activeScreen\}>\{renderActiveScreen\(\)\}<\/AppErrorBoundary>\s*\{showBottomNavigation/);
// Named while rendering: an effect of a screen that failed to render would never run.
assert.match(app, /\n  setErrorScreen\(session \? activeScreen : 'auth'\);\n/);
assert.doesNotMatch(app, /useEffect\([^)]*setErrorScreen/);
// Installed before the first render; a local build sends nothing; the report carries no account.
assert.ok(main.indexOf('installErrorReporting({') < main.indexOf('createRoot('));
assert.match(main, /send: build && build !== 'dev' && supabase\s*\? async \(report\) => !\(await supabase\.rpc\('report_client_error', \{ p_report: report \}\)\)\.error\s*: null/);
assert.doesNotMatch(read('src/lib/errorReports.js'), /user_id|userId|email:|location\.href|document\.URL/);
// Every request of the app passes the reporter on its way back.
const client = read('src/lib/supabase.js');
assert.match(client, /const reportingFetch = async \(input, init\) => \{\s*const response = await resilientFetch\(input, init\);\s*if \(!response\.ok\) reportFailedRequest\(input, init, response\);\s*return response;\s*\};/);
// Since #207 the client's fetch keeps the server's answers for a time without a network; it still
// goes to the server through the reporting fetch.
assert.match(client, /createOfflineReadFetch\(reportingFetch,/);
assert.match(client, /fetch: offlineReadFetch,/);

// Type scale: 20px heading, 14px text and button; the app's 38px button with a 12px corner.
const block = (selector) => css.match(new RegExp(`${selector.replace(/[.\s]/g, (char) => (char === '.' ? '\\.' : '\\s'))}\\{([^}]*)\\}`))[1];
assert.match(block('.app-error-screen'), /width:min\(100vw,430px\)/);
assert.match(block('.app-error-screen'), /min-height:100dvh/);
assert.match(block('.app-error-screen h1'), /font-size:var\(--gym-type-l\)/);
assert.match(block('.app-error-screen p'), /font-size:var\(--gym-type-s\)/);
assert.match(block('.app-error-reload'), /min-height:var\(--control-button\)/);
assert.match(block('.app-error-reload'), /border-radius:var\(--radius-sm\)/);
assert.match(block('.app-error-reload'), /font-size:var\(--gym-type-s\)/);
// Both themes: only tokens, no colour of its own.
assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i);
assert.match(block('.app-error-reload'), /background:var\(--ink\);\s*color:var\(--bg\)/);

console.log('App errors: a message instead of a white screen, reports without personal data.');
