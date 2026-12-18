// Issue #213: the table of error reports. This runs the migration on a disposable PostgreSQL
// (PGlite, no network): anybody may send a report through the function, nobody but the service
// role reads or writes the table, every field is cut, a flood is refused and old reports go.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const db = new PGlite();
const rows = async (sql, values) => (await db.query(sql, values)).rows;
const refused = async (sql, values) => assert.rejects(db.query(sql, values), (error) => error.code === '42501', sql);
const as = (role) => db.exec(`reset role; set role ${role}`);
const send = (report) => db.query('select public.report_client_error($1)', [report]);

try {
  await db.exec('create role authenticated; create role anon; create role service_role bypassrls; grant usage on schema public to authenticated, anon, service_role;');
  const migration = read('../supabase/migrations/20261218150000_client_error_reports.sql');
  await db.exec(migration);
  // Applying it twice is safe.
  await db.exec(migration);
  // The second part: two more kinds of source, everything else as before.
  const sources = read('../supabase/migrations/20261218170000_client_error_reports_sources.sql');
  await db.exec(sources);
  await db.exec(sources);

  const report = {
    occurred_at: '2026-12-18T09:30:00.000Z', source: 'render', screen: 'workout-session', build: 'a'.repeat(40),
    message: "TypeError: Cannot read properties of undefined (reading 'sets')", stack: 'TypeError\n    at WorkoutSessionScreen (index.js:1:2)', component_stack: 'at WorkoutSessionScreen',
    user_agent: 'Mozilla/5.0 (iPhone)', viewport: '390x844@3', standalone: true, language: 'ru-RU', online: true,
  };

  // A signed-in user and a visitor on the sign-in screen both report; neither sees the table.
  for (const role of ['authenticated', 'anon']) {
    await as(role);
    await send(report);
    await refused('select * from public.client_error_reports');
    await refused("insert into public.client_error_reports(source, message) values ('error', 'forged')");
    await refused('delete from public.client_error_reports');
  }
  await as('service_role');
  const stored = await rows('select * from public.client_error_reports order by id');
  assert.equal(stored.length, 2);
  const { id, created_at: createdAt, occurred_at: occurredAt, ...fields } = stored[0];
  assert.deepEqual(fields, Object.fromEntries(Object.entries(report).filter(([key]) => key !== 'occurred_at')));
  assert.equal(new Date(occurredAt).toISOString(), report.occurred_at);
  assert.ok(createdAt instanceof Date);
  assert.deepEqual(Object.keys(stored[0]).sort(), ['build', 'component_stack', 'created_at', 'id', 'language', 'message', 'occurred_at', 'online', 'screen', 'source', 'stack', 'standalone', 'user_agent', 'viewport'], 'no column for an account or an address');

  // Whatever is sent, the server cuts it and does not fail.
  await as('anon');
  await send({ message: 'm'.repeat(9000), stack: 's'.repeat(9000), component_stack: 'c'.repeat(9000), user_agent: 'u'.repeat(900), screen: 'x'.repeat(200), build: 'b'.repeat(200), viewport: 'v'.repeat(200), language: 'l'.repeat(200), source: 'made-up', occurred_at: 'not a date', standalone: 'maybe', online: 7, user_id: 'somebody', email: 'anna@example.com' });
  await send({ message: '   ' });
  await send({});
  await send(null);
  await as('service_role');
  const [cut] = await rows('select * from public.client_error_reports order by id desc limit 1');
  assert.deepEqual([cut.message.length, cut.stack.length, cut.component_stack.length, cut.user_agent.length, cut.screen.length, cut.build.length, cut.viewport.length, cut.language.length], [500, 4000, 4000, 300, 60, 60, 30, 20]);
  assert.deepEqual([cut.source, cut.occurred_at, cut.standalone, cut.online], ['other', null, null, null]);
  assert.doesNotMatch(JSON.stringify(cut), /somebody|anna@example\.com/, 'fields the table does not know are dropped');
  assert.equal((await rows('select count(*)::int as n from public.client_error_reports'))[0].n, 3, 'a report without a text is not stored');

  // A refused request and a handled failure keep their kind; an unknown kind is «other».
  await as('authenticated');
  for (const source of ['request', 'console', 'error', 'unhandledrejection', 'render']) await send({ ...report, source, message: `kind ${source}` });
  await as('service_role');
  assert.deepEqual((await rows("select source from public.client_error_reports where message like 'kind %' order by id")).map((row) => row.source), ['request', 'console', 'error', 'unhandledrejection', 'render']);
  await db.exec("delete from public.client_error_reports where message like 'kind %'");

  // Reports older than 90 days go when the next one arrives.
  await db.exec("update public.client_error_reports set created_at = now() - interval '91 days' where id = (select min(id) from public.client_error_reports)");
  await as('authenticated');
  await send({ ...report, message: 'after the old one' });
  await as('service_role');
  assert.equal((await rows("select count(*)::int as n from public.client_error_reports where created_at < now() - interval '90 days'"))[0].n, 0);
  assert.equal((await rows('select count(*)::int as n from public.client_error_reports'))[0].n, 3);

  // A flood: 300 reports an hour from everybody together, the rest are dropped silently.
  await db.exec("insert into public.client_error_reports(source, message) select 'error', 'flood ' || n from generate_series(1, 297) n");
  await as('anon');
  await send({ ...report, message: 'over the limit' });
  await as('service_role');
  assert.equal((await rows('select count(*)::int as n from public.client_error_reports'))[0].n, 300);
  assert.equal((await rows("select count(*)::int as n from public.client_error_reports where message = 'over the limit'"))[0].n, 0);
  // An hour later the door is open again.
  await db.exec("update public.client_error_reports set created_at = now() - interval '2 hours'");
  await as('anon');
  await send({ ...report, message: 'next hour' });
  await as('service_role');
  assert.equal((await rows("select count(*)::int as n from public.client_error_reports where message = 'next hour'"))[0].n, 1);

  // The function runs with a fixed search path and is not open to PUBLIC by default.
  const [fn] = await rows("select prosecdef, proconfig from pg_proc where proname = 'report_client_error'");
  assert.equal(fn.prosecdef, true);
  assert.deepEqual(fn.proconfig, ['search_path=""']);
  assert.equal((await rows("select count(*)::int as n from pg_policies where tablename = 'client_error_reports'"))[0].n, 0);
  assert.equal((await rows("select relrowsecurity from pg_class where relname = 'client_error_reports'"))[0].relrowsecurity, true);

  console.log('Error reports: written through the function only, cut, capped and kept for 90 days.');
} finally {
  await db.close();
}
