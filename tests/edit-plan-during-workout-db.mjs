// Issue #293: the plan of the workouts still to do is edited calmly while a workout goes on.
//   * Before, while any workout of the program was active, the server refused every change of the
//     plan: a move on the home card or in «График», a skip, «Сделать сегодня», an undo. First
//     reproduced on the functions as they were (20261216180000).
//   * Now the rest of the plan changes and only the workout going on keeps its day and status;
//     a change that would move it is refused and changes nothing.
// Runs the live schema (fixture) and the migrations in a disposable PGlite database.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const schema = JSON.parse(read('./fixtures/catalog-live-schema-20261015.json'));
const migrationsBefore = [
  '20261108140000_start_program_with_selected_weekdays.sql',
  '20261109145203_sync_not_started_workouts_with_program_edits.sql',
  '20261109170000_keep_chosen_training_weekdays.sql',
  '20261127120000_second_workout_same_day.sql',
  '20261129170000_swap_scheduled_workouts.sql',
  '20261216180000_flexible_workout_order.sql',
].map((name) => read(`../supabase/migrations/${name}`));
const migration = read('../supabase/migrations/20261221120000_edit_plan_during_workout.sql');

const db = new PGlite();
const alice = '00000000-0000-4000-8000-000000000001';
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => (await q(sql, args))[0]?.value;
const login = async (id) => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]); await db.exec('set role authenticated'); };
const asAdmin = async (run) => { await db.exec('reset role'); try { return await run(); } finally { await db.exec('set role authenticated'); } };
const quote = (value) => '"' + value.replaceAll('"', '""') + '"';
const rejects = async (promise, pattern, label) => {
  await assert.rejects(promise, (error) => { assert.match(error.message, pattern, label); return true; }, label);
};

// Workouts at home and in the gym take turns, one every other day, two rounds.
const exercise = (name) => ({ exercise_id: null, exercise_name_snapshot: name, prescription_snapshot: '2×10', sets: [{ reps: 10 }, { reps: 10 }] });
const program = {
  name: 'Программа', week_count: 1, structure_mode: 'cycle', cycle_repeat_count: 2, schedule_mode: 'custom',
  weeks: [{ workouts: ['Дом 1', 'Зал 1', 'Дом 2', 'Зал 2'].map((name) => ({ name, rest_days_after: 1, exercises: [exercise(`${name}: упражнение`)] })) }],
};
const move = (workoutId, targetId) => scalar('select move_scheduled_workout($1,$2) value', [workoutId, targetId]);
const doToday = (workoutId) => scalar('select do_scheduled_workout_today($1) value', [workoutId]);
const skip = (...ids) => scalar('select skip_scheduled_workouts($1::uuid[]) value', [ids]);
const undo = (arrangement) => scalar('select arrange_scheduled_workouts($1::jsonb) value', [JSON.stringify(arrangement)]);
const reschedule = (workoutId, offset) => scalar('select reschedule_scheduled_workout($1, current_date + $2::int) value', [workoutId, offset]);
const rescheduleScoped = (workoutId, offset, scope) => scalar('select reschedule_scheduled_workout_scoped($1, current_date + $2::int, $3) value', [workoutId, offset, scope]);
// `day` counts from today.
const plan = (participationId) => q(`
  select sw.id, sw.sequence_number::int seq, sw.workout_name name, sw.status, (sw.scheduled_date - current_date)::int as day
  from scheduled_workouts sw where sw.user_program_id = $1 order by sw.sequence_number`, [participationId]);
const todo = async (participationId) => (await plan(participationId)).filter((row) => row.status === 'scheduled').map((row) => `${row.name} +${row.day}`);
const consistent = async (participationId, label) => {
  const rows = await plan(participationId);
  assert.deepEqual(rows.map((row) => row.day), rows.map((row) => row.day).sort((a, b) => a - b), `${label}: the order follows the dates`);
};

try {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;create schema private;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated,anon,service_role;
    insert into auth.users values('${alice}');`);
  for (const table of schema.tables) await db.exec(table.ddl);
  for (const constraint of [...schema.constraints].sort((a, b) => Number(a.foreign) - Number(b.foreign))) await db.exec(constraint.sql);
  for (const sql of schema.indexes) await db.exec(sql);
  for (const fn of schema.functions) await db.exec(fn.sql);
  for (const sql of schema.triggers) await db.exec(sql);
  for (const p of schema.policies) await db.exec(`create policy ${quote(p.name)} on public.${quote(p.table)} as ${p.permissive} for ${p.cmd} to ${p.roles.map(quote).join(',')} ${p.qual ? 'using (' + p.qual + ')' : ''} ${p.check ? 'with check (' + p.check + ')' : ''}`);
  for (const table of schema.tables) if (table.rls) await db.exec(`alter table public.${quote(table.name)} enable row level security`);
  for (const grant of schema.grants) await db.exec(`grant ${grant.privilege} on public.${quote(grant.table)} to ${quote(grant.role)}`);
  await db.exec("alter table public.programs add column if not exists details jsonb not null default '{}'::jsonb");
  for (const sql of migrationsBefore) await db.exec(sql);
  await login(alice);

  const programId = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(program)]);
  const participation = await scalar('select start_program($1,current_date) value', [programId]);
  const p = await plan(participation);
  const start = ['Дом 1 +0', 'Зал 1 +2', 'Дом 2 +4', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14'];
  assert.deepEqual(await todo(participation), start);
  // Today's workout goes on.
  const session = await scalar('select start_workout($1) value', [p[0].id]);

  // --- Before: the whole plan is closed while it goes on (the error report of the issue). ---
  await rejects(doToday(p[2].id), /Cannot change the schedule during an active workout/, 'before: «Сделать сегодня»');
  await rejects(move(p[3].id, p[1].id), /Cannot change the schedule during an active workout/, 'before: a move in «График»');
  await rejects(skip(p[1].id), /during an active workout/, 'before: a skip');
  await rejects(rescheduleScoped(p[1].id, 3, 'single'), /Cannot reschedule during an active workout/, 'before: the pencil on the home card');
  await rejects(reschedule(p[1].id, 3), /Cannot reschedule during an active workout/, 'before: «Перенести» in «График»');

  await asAdmin(() => db.exec(migration));

  // --- After: the same changes of the future workouts pass, the workout going on stays. ---
  const going = async () => { const row = (await plan(participation)).find((item) => item.id === p[0].id); return [row.status, row.day]; };
  // The pencil: only this workout, then this one and the rest.
  await rescheduleScoped(p[1].id, 3, 'single');
  assert.deepEqual(await todo(participation), ['Дом 1 +0', 'Зал 1 +3', 'Дом 2 +4', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await rescheduleScoped(p[1].id, 3, 'tail');
  assert.deepEqual(await todo(participation), ['Дом 1 +0', 'Зал 1 +3', 'Дом 2 +5', 'Зал 2 +7', 'Дом 1 +9', 'Зал 1 +11', 'Дом 2 +13', 'Зал 2 +15']);
  // «Перенести» in «График» moves the rest in the rhythm of the program.
  await reschedule(p[1].id, 2);
  assert.deepEqual(await todo(participation), start);
  assert.deepEqual(await going(), ['scheduled', 0], 'the workout going on keeps its day');
  // A move in «График» and its undo.
  const moved = await move(p[3].id, p[1].id);
  assert.deepEqual(await todo(participation), ['Дом 1 +0', 'Зал 2 +2', 'Зал 1 +4', 'Дом 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await consistent(participation, 'a move during the workout');
  await undo(moved);
  assert.deepEqual(await todo(participation), start, 'a move is undone');
  // A skip: the skipped one stands in front, the workout going on keeps its day; then undone.
  const skipped = await skip(p[1].id);
  assert.deepEqual(await todo(participation), ['Дом 1 +0', 'Дом 2 +2', 'Зал 2 +4', 'Дом 1 +6', 'Зал 1 +8', 'Дом 2 +10', 'Зал 2 +12']);
  assert.deepEqual(await going(), ['scheduled', 0]);
  await consistent(participation, 'a skip during the workout');
  await undo(skipped.undo);
  assert.deepEqual(await plan(participation), p, 'a skip is undone');
  // A skipped workout comes back to today next to the one going on.
  await skip(p[1].id);
  await rescheduleScoped(p[1].id, 0, 'single');
  assert.deepEqual((await todo(participation)).slice(0, 3), ['Зал 1 +0', 'Дом 1 +0', 'Дом 2 +2']);

  // --- What would move the workout going on is refused and changes nothing. ---
  const kept = await plan(participation);
  await rejects(move(p[0].id, p[3].id), /Cannot move the workout that is going on/, 'it is not dragged itself');
  await rejects(move(p[3].id, p[0].id), /Cannot move the workout that is going on/, 'nor pushed out of its place');
  await rejects(doToday(p[3].id), /Cannot move the workout that is going on/, 'nor by «Сделать сегодня» (the app finishes it first)');
  await rejects(rescheduleScoped(p[0].id, 1, 'single'), /Cannot move the workout that is going on/, 'nor by the pencil');
  await rejects(reschedule(p[0].id, 1), /Cannot move the workout that is going on/, 'nor by «Перенести»');
  assert.deepEqual(await plan(participation), kept, 'the refusals change nothing');

  // It is finished as usual, on its day.
  await q('select complete_workout($1)', [session]);
  assert.deepEqual(await going(), ['completed', 0]);
  console.log('Editing the plan during a workout passed: before closed, after the pencil, «Перенести», moves, skips and undo pass, the workout going on stays.');
} finally {
  await db.close();
}
