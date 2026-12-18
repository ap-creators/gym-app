// Issue #213, third part: the error reports become tasks of the backlog once a day.
// The reasoning (supabase/functions/error-reports-digest/digest.js) runs here under Node, the
// migration on a disposable PostgreSQL with stand-ins for pg_cron, pg_net and the Vault.
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupReports, issueBody, issueTitle, planDigest, priorityOf, repeatComment, signatureIn, signatureOf } from '../supabase/functions/error-reports-digest/digest.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
let nextId = 0;
const row = (values) => ({ id: ++nextId, created_at: '2026-12-18T09:00:00+00:00', occurred_at: '2026-12-18T08:59:00+00:00', source: 'render', screen: 'statistics', build: '0709c722b060050ef6799aa51e8228330a537876', message: "TypeError: Cannot read properties of undefined (reading 'sets')", stack: "TypeError: Cannot read properties of undefined (reading 'sets')\n    at StatisticsScreen (index-Dk.js:1:2)", component_stack: 'at StatisticsScreen\n    at App', user_agent: iphone, standalone: true, ...values });

// --- The same error told many times is one group; numbers and cleaned values do not split it.
assert.equal(signatureOf({ source: 'console', message: 'Unable to load page 3 of 12 for [id]' }), signatureOf({ source: 'console', message: 'Unable to load page 15 of 40 for [id]' }));
assert.notEqual(signatureOf({ source: 'console', message: 'Unable to load recipes' }), signatureOf({ source: 'console', message: 'Unable to load meal plans' }));
assert.notEqual(signatureOf({ source: 'error', message: 'x is not a function' }), signatureOf({ source: 'render', message: 'x is not a function' }), 'the kind is part of the error');
assert.match(signatureOf(row({})), /^[0-9a-f]{16}$/);

const refusal = 'POST /rest/v1/rpc/start_workout → 400 P0001: Future workout cannot be started';
const groups = groupReports([
  row({}),
  row({ screen: 'statistics', user_agent: android, standalone: false, occurred_at: '2026-12-18T10:30:00+00:00' }),
  row({ source: 'request', screen: 'home', message: refusal, stack: null, component_stack: null }),
  row({ screen: 'home', build: '958c1fc0000000000000000000000000000000000', occurred_at: '2026-12-17T07:00:00+00:00' }),
]);
assert.equal(groups.length, 2);
const [crash, refused] = groups;
assert.deepEqual([crash.count, crash.ids.length, crash.source], [3, 3, 'render'], 'the most frequent group is first');
assert.deepEqual(crash.screens, [['statistics', 2], ['home', 1]]);
assert.deepEqual(crash.builds, [['0709c72', 2], ['958c1fc', 1]]);
assert.deepEqual(crash.devices, [['iOS, Chrome', 2], ['Android, Chrome', 1]]);
assert.deepEqual([crash.firstAt, crash.lastAt, crash.standalone], ['2026-12-17T07:00:00+00:00', '2026-12-18T10:30:00+00:00', 2]);

// --- A task in the words and the layout of the backlog.
assert.equal(issueTitle(crash), "Экран не открылся (статистика): TypeError: Cannot read properties of undefined (reading 'sets')");
assert.equal(issueTitle(refused), `Сервер отказал (главная): ${refusal}`);
assert.ok(issueTitle({ ...crash, message: 'x'.repeat(400) }).length < 160);
const body = issueBody(crash);
for (const part of ['## Проблема', '## Что известно', 'Сколько раз: **3 раза**, с 17 декабря по 18 декабря.', 'Экран: статистика (2), главная (1).', 'Версия сборки: 0709c72 (2), 958c1fc (1).', 'Устройства: iOS, Chrome (2), Android, Chrome (1); с экрана «Домой»: 2.', '## Текст ошибки', '## Где в коде', 'at StatisticsScreen (index-Dk.js:1:2)', '## Какой экран рисовался', '## Что требуется', '## Критерии готовности', '**Приоритет:** P1 — высокий.', 'закройте задачу как «не планируется»']) assert.ok(body.includes(part), part);
assert.equal(signatureIn(body), crash.signature, 'the task carries the signature of its error');
assert.equal(signatureIn('## Проблема\nЗадача от бота'), null);
assert.doesNotMatch(issueBody(refused), /## Где в коде/, 'a refusal has no stack');
assert.match(issueBody(crash, { reopenedFrom: 270 }), /уже закрыта в #270 и появилась снова/);
// A stack cannot close the code block it is quoted in.
assert.doesNotMatch(issueBody({ ...crash, stack: 'at a\n```\n## Проблема' }).split('## Где в коде')[1].split('## Какой экран')[0].replace(/^\n```\n/, '').replace(/\n```\n\n$/, ''), /```/);
assert.deepEqual([crash, refused, { source: 'request', message: 'GET /rest/v1/programs → 503' }, { source: 'console', message: 'Unable to load recipes' }].map(priorityOf), ['P1', 'P2', 'P1', 'P2']);
assert.match(repeatComment(crash), /^Ошибка повторилась\.\n\n- Сколько раз: \*\*3 раза\*\*/);
assert.match(issueBody({ ...crash, count: 21 }), /\*\*21 раз\*\*/);

// --- One task per error: what already exists decides.
const issue = (number, group, values = {}) => ({ number, state: 'open', state_reason: null, closed_at: null, body: issueBody(group), ...values });
assert.deepEqual(planDigest(groups, []).map((step) => step.action), ['create', 'create']);
assert.deepEqual(planDigest(groups, [issue(270, crash), { number: 12, state: 'open', body: 'no signature' }]).map((step) => [step.action, step.issue ?? null]), [['comment', 270], ['create', null]]);
// «Не планируется» mutes the error for good.
assert.deepEqual(planDigest(groups, [issue(270, crash), issue(271, refused, { state: 'closed', state_reason: 'not_planned', closed_at: '2026-12-01T00:00:00Z' })]).map((step) => step.action), ['comment', 'ignore']);
// Fixed and closed: phones that have not updated yet do not bring it back, a later report does.
const closed = (closedAt) => [issue(270, crash, { state: 'closed', state_reason: 'completed', closed_at: closedAt })];
assert.equal(planDigest([crash], closed('2026-12-17T12:00:00Z'))[0].action, 'ignore', 'a report a day after the fix');
const again = planDigest([crash], closed('2026-12-10T12:00:00Z'))[0];
assert.deepEqual([again.action, again.reopenedFrom], ['create', 270]);
// The newest task of an error is the one that counts.
assert.equal(planDigest([crash], [...closed('2026-12-01T00:00:00Z'), issue(280, crash)])[0].issue, 280);
// A flood makes ten tasks a run, the rest wait.
const flood = groupReports(Array.from({ length: 14 }, (_, index) => row({ message: `failure ${'abcdefghijklmn'[index]}` })));
assert.deepEqual(planDigest(flood, []).map((step) => step.action), [...Array(10).fill('create'), ...Array(4).fill('wait')]);

// --- The function: who may call it, what it reads, what it marks.
const fn = read('../supabase/functions/error-reports-digest/index.ts');
assert.match(fn, /request\.headers\.get\("x-digest-key"\)/);
assert.match(fn, /admin\.rpc\("gym_verify_push_cron_token", \{ p_token: key \}\)/);
assert.ok(fn.indexOf('gym_verify_push_cron_token') < fn.indexOf('.from("client_error_reports")'), 'nothing is read before the caller is known');
assert.match(fn, /Deno\.env\.get\("GITHUB_ISSUES_TOKEN"\)/);
assert.match(fn, /\.is\("digested_at", null\)\.order\("id", \{ ascending: true \}\)\.limit\(MAX_ROWS\)/);
assert.match(fn, /!issue\.pull_request/);
assert.match(fn, /else \{ summary\.waiting \+= 1; continue; \}\s*done\.push\(\.\.\.step\.group\.ids\);/, 'a group that waits or failed stays unread');
assert.match(fn, /\.update\(\{ digested_at: readAt \}\)\.in\("id", done\.slice\(start, start \+ MARK_CHUNK\)\)/, 'a thousand ids do not go into one address');
assert.doesNotMatch(fn, /user_id|email/);

// --- The migration: the column, the daily call with the cron token, nobody else may call.
const db = new PGlite();
try {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls; grant usage on schema public to authenticated, anon, service_role;
    create schema vault; create table vault.decrypted_secrets(name text primary key, decrypted_secret text);
    create schema net; create table net.sent(url text, body jsonb, headers jsonb, timeout_milliseconds int);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into net.sent values (url, body, headers, timeout_milliseconds); select 1::bigint $$;
    create schema cron; create table cron.job(jobname text primary key, schedule text, command text);
    create function cron.schedule(job text, timing text, command text) returns bigint language sql as $$ insert into cron.job values (job, timing, command) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command; select 1::bigint $$;`);
  for (const name of ['20261218150000_client_error_reports.sql', '20261218170000_client_error_reports_sources.sql', '20261218190000_error_reports_digest.sql', '20261218190000_error_reports_digest.sql']) await db.exec(read(`../supabase/migrations/${name}`));
  const rows = async (sql) => (await db.query(sql)).rows;
  assert.deepEqual(await rows('select * from cron.job'), [{ jobname: 'gym-error-digest', schedule: '0 8 * * *', command: 'select private.dispatch_error_digest();' }]);
  await assert.rejects(db.exec('select private.dispatch_error_digest()'), /Cron secret not configured/);
  await db.exec("insert into vault.decrypted_secrets values ('gym_push_cron_token', 'stand-token')");
  await db.exec('select private.dispatch_error_digest()');
  assert.deepEqual(await rows('select * from net.sent'), [{ url: 'https://sjggdpyficjkpcmybbfr.supabase.co/functions/v1/error-reports-digest', body: {}, headers: { 'Content-Type': 'application/json', 'x-digest-key': 'stand-token' }, timeout_milliseconds: 60000 }]);
  // A new report is unread; neither a visitor nor a user can call the dispatch.
  await db.exec("select public.report_client_error('{\"message\":\"boom\",\"source\":\"error\"}')");
  assert.deepEqual(await rows('select digested_at from public.client_error_reports'), [{ digested_at: null }]);
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`reset role; set role ${role}`);
    await assert.rejects(db.exec('select private.dispatch_error_digest()'), (error) => error.code === '42501');
  }
} finally {
  await db.close();
}

console.log('Error digest: one task per error, comments for repeats, muted by «не планируется».');
