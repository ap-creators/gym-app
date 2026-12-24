// The time of an interrupted workout. A pause adds the time before it to active_duration_seconds, a resume moves
// started_at to now: abandon_workout has to count like complete_workout does, and before the migration it did not.
// Runs the live schema (fixture) and the migration in a disposable PGlite database. No calendar dates are compared.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const schema = JSON.parse(read('./fixtures/catalog-live-schema-20261015.json'));
const migration = read('../supabase/migrations/20261224120000_abandon_workout_counts_pauses.sql');

const db = new PGlite();
const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => (await q(sql, args))[0]?.value;
const login = async (id) => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]); await db.exec('set role authenticated'); };
const asAdmin = async (run) => { await db.exec('reset role'); try { return await run(); } finally { await db.exec('set role authenticated'); } };
const quote = (value) => '"' + value.replaceAll('"', '""') + '"';

const MINUTE = 60;
const program = { name: 'Программа', week_count: 1, structure_mode: 'cycle', cycle_repeat_count: 1, schedule_mode: 'custom',
  weeks: [{ workouts: ['A', 'B'].map((name) => ({ name, rest_days_after: 1, exercises: [{ exercise_id: null, exercise_name_snapshot: 'Жим', prescription_snapshot: '1×10', sets: [{ reps: 10 }] }] })) }] };
// A workout of today that has just begun, with its one set recorded.
async function begin() {
  const programId = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(program)]);
  const participation = await scalar('select start_program($1, current_date) value', [programId]);
  const day = await scalar('select id value from scheduled_workouts where user_program_id = $1 order by sequence_number limit 1', [participation]);
  const session = await scalar('select start_workout($1) value', [day]);
  await q('update performed_sets set weight = 60, reps = 8, completed = true where workout_session_exercise_id in (select id from workout_session_exercises where workout_session_id = $1)', [session]);
  return { day, session, participation };
}
// Time goes by: the moments of the session move into the past.
const pass = (session, seconds) => asAdmin(() => db.query(`update workout_sessions set started_at = started_at - $2::int * interval '1 second', paused_at = paused_at - $2::int * interval '1 second' where id = $1`, [session, seconds]));
const pause = ({ day }) => q('select pause_workout($1)', [day]);
const resume = ({ day }) => q('select resume_workout($1)', [day]);
const abandon = ({ session }) => scalar('select abandon_workout($1) value', [session]);
const row = async ({ session }) => (await q(`select ws.status, ws.active_duration_seconds::int as seconds, ws.paused_at, ws.ended_at is not null as ended, sw.status as day
  from workout_sessions ws join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where ws.id = $1`, [session]))[0];
// The database is quick, but not instant.
const about = (actual, wanted, label) => assert.ok(actual >= wanted && actual <= wanted + 5, `${label}: ${actual} seconds instead of ${wanted}`);

async function paused() { const workout = await begin(); await pass(workout.session, 10 * MINUTE); await pause(workout); await pass(workout.session, 60 * MINUTE); return workout; }
async function resumed(after = 5 * MINUTE) { const workout = await paused(); await resume(workout); await pass(workout.session, after); return workout; }

try {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;create schema private;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated,anon,service_role;
    insert into auth.users values('${alice}'),('${bob}');`);
  for (const table of schema.tables) await db.exec(table.ddl);
  for (const constraint of [...schema.constraints].sort((a, b) => Number(a.foreign) - Number(b.foreign))) await db.exec(constraint.sql);
  for (const sql of schema.indexes) await db.exec(sql);
  for (const fn of schema.functions) await db.exec(fn.sql);
  for (const sql of schema.triggers) await db.exec(sql);
  for (const p of schema.policies) await db.exec(`create policy ${quote(p.name)} on public.${quote(p.table)} as ${p.permissive} for ${p.cmd} to ${p.roles.map(quote).join(',')} ${p.qual ? 'using (' + p.qual + ')' : ''} ${p.check ? 'with check (' + p.check + ')' : ''}`);
  for (const table of schema.tables) if (table.rls) await db.exec(`alter table public.${quote(table.name)} enable row level security`);
  for (const grant of schema.grants) await db.exec(`grant ${grant.privilege} on public.${quote(grant.table)} to ${quote(grant.role)}`);
  await db.exec("alter table public.programs add column if not exists details jsonb not null default '{}'::jsonb");
  await login(alice);

  // --- Before: the pause counted as training, and what was done before it was lost. ---
  const wasPaused = await paused(); await abandon(wasPaused);
  about((await row(wasPaused)).seconds, 70 * MINUTE, 'before: an hour on pause was counted');
  const wasResumed = await resumed(); await abandon(wasResumed);
  about((await row(wasResumed)).seconds, 10 * MINUTE, 'before: the five minutes after the pause were lost');

  await asAdmin(() => db.exec(migration));

  // --- After. ---
  const straight = await begin(); await pass(straight.session, 25 * MINUTE);
  assert.equal(await abandon(straight), straight.session, 'the session comes back as before');
  about((await row(straight)).seconds, 25 * MINUTE, 'without a pause');

  const onPause = await paused(); await abandon(onPause);
  about((await row(onPause)).seconds, 10 * MINUTE, 'on pause');

  const goesOn = await resumed(); await abandon(goesOn);
  about((await row(goesOn)).seconds, 15 * MINUTE, 'resumed after a pause');

  const long = await resumed(40 * MINUTE); await abandon(long);
  about((await row(long)).seconds, 50 * MINUTE, 'resumed, longer after the pause than before it');

  const ahead = await begin(); await pass(ahead.session, -10 * MINUTE); await abandon(ahead);
  assert.equal((await row(ahead)).seconds, 0, 'never negative');

  for (const workout of [straight, onPause, goesOn, long, ahead]) {
    const { status, day, ended, paused_at } = await row(workout);
    assert.deepEqual({ status, day, ended, paused_at }, { status: 'abandoned', day: 'skipped', ended: true, paused_at: null }, 'interrupted, skipped in the plan, not on pause');
    assert.deepEqual(await q(`select ps.weight::float8 weight, ps.reps, ps.completed from performed_sets ps join workout_session_exercises e on e.id = ps.workout_session_exercise_id where e.workout_session_id = $1`, [workout.session]),
      [{ weight: 60, reps: 8, completed: true }], 'its set is kept');
  }

  // --- Who may do it: as before. ---
  const own = await begin();
  await login(bob);
  await assert.rejects(abandon(own), /not found or access denied/, 'not the workout of another person');
  await login(alice);
  await abandon(own);
  await assert.rejects(abandon(own), (error) => error.code === 'P0002', 'a workout that is over is not interrupted again: the app reads P0002');
  const rights = (await q(`select p.prosecdef, p.proconfig, has_function_privilege('authenticated', p.oid, 'execute') person, has_function_privilege('anon', p.oid, 'execute') guest from pg_proc p where p.proname = 'abandon_workout'`));
  assert.deepEqual(rights, [{ prosecdef: false, proconfig: ['search_path=""'], person: true, guest: false }]);

  // The file of the schema says the same as the migration.
  const body = (sql) => sql.slice(sql.indexOf('create or replace function public.abandon_workout')).split('$$')[1];
  assert.equal(body(read('../supabase/schema/workout-session-abandon.sql')), body(migration));
  console.log('Interrupted workout: its time is counted right without a pause, on pause and after one.');
} finally { await db.close(); }
