// Issue #292: in «График» a new date moves only the chosen workout, and the app then asks whether
// the rest of the program moves too.
//   * Before, «Только эту тренировку» was refused for a date after the next workout, so a workout
//     could not be put off by a few days without moving the whole plan.
//   * Now the app writes that move as an arrangement: the workout takes the new date and steps over
//     the ones it passes, they keep their dates. «Вернуть» takes back both kinds of move.
// The arrangement is built by the app (src/lib/workoutOrder.js) and checked here on the functions
// of the server, in a disposable PGlite database with the live schema (fixture) and the migrations.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { singleMoveArrangement, tailBeforeMove } from '../src/lib/workoutOrder.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const schema = JSON.parse(read('./fixtures/catalog-live-schema-20261015.json'));
const migrations = [
  '20261108140000_start_program_with_selected_weekdays.sql',
  '20261109145203_sync_not_started_workouts_with_program_edits.sql',
  '20261109170000_keep_chosen_training_weekdays.sql',
  '20261127120000_second_workout_same_day.sql',
  '20261129170000_swap_scheduled_workouts.sql',
  '20261216180000_flexible_workout_order.sql',
  '20261221120000_edit_plan_during_workout.sql',
].map((name) => read(`../supabase/migrations/${name}`));

const db = new PGlite();
const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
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
const arrange = (arrangement) => scalar('select arrange_scheduled_workouts($1::jsonb) value', [JSON.stringify(arrangement)]);
const rescheduleScoped = (workoutId, offset, scope) => scalar('select reschedule_scheduled_workout_scoped($1, current_date + $2::int, $3) value', [workoutId, offset, scope]);
const day = (offset) => scalar("select to_char(current_date + $1::int, 'YYYY-MM-DD') value", [offset]);
// `day` counts from today, `exercise` proves that a workout keeps its content.
const plan = (participationId) => q(`
  select sw.id, sw.sequence_number::int seq, sw.workout_name name, sw.status, (sw.scheduled_date - current_date)::int as day,
    (select min(swe.exercise_name_snapshot) from scheduled_workout_exercises swe where swe.scheduled_workout_id = sw.id) exercise
  from scheduled_workouts sw where sw.user_program_id = $1 order by sw.sequence_number`, [participationId]);
const todo = async (participationId) => (await plan(participationId)).filter((row) => row.status === 'scheduled').map((row) => `${row.name} +${row.day}`);
// The rows as the app reads them before a move.
const rowsOfApp = (participationId) => q(`
  select id, sequence_number::int sequence_number, to_char(scheduled_date, 'YYYY-MM-DD') scheduled_date, status
  from scheduled_workouts where user_program_id = $1 and status = 'scheduled' order by sequence_number`, [participationId]);
const startDate = (participationId) => scalar("select to_char(start_date, 'YYYY-MM-DD') value from user_programs where id = $1", [participationId]);
// «Только эту тренировку», the way moveWorkoutToDate does it.
const moveOne = async (participationId, workoutId, offset) => {
  const workouts = singleMoveArrangement(await rowsOfApp(participationId), workoutId, await day(offset));
  const first = workouts.find((row) => row.sequence_number === 1);
  return arrange({ user_program_id: participationId, start_date: first?.scheduled_date ?? null, workouts });
};
const consistent = async (participationId, label) => {
  const rows = (await plan(participationId)).filter((row) => row.status === 'scheduled');
  assert.deepEqual(rows.map((row) => row.day), rows.map((row) => row.day).sort((a, b) => a - b), `${label}: the order follows the dates`);
  assert.equal(new Set(rows.map((row) => row.seq)).size, rows.length, `${label}: every workout has its own place`);
  for (const row of rows) assert.equal(row.exercise, `${row.name}: упражнение`, `${label}: ${row.name} keeps its exercises`);
};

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
  for (const sql of migrations) await db.exec(sql);
  await login(alice);

  const programId = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(program)]);
  const participation = await scalar('select start_program($1,current_date) value', [programId]);
  const p = await plan(participation);
  const start = ['Дом 1 +0', 'Зал 1 +2', 'Дом 2 +4', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14'];
  assert.deepEqual(await todo(participation), start);

  // --- Before: the server's own «только эту» stops at the next workout. ---
  await rejects(rescheduleScoped(p[1].id, 5, 'single'), /after the next workout/, 'before: one workout cannot be put off past the next one');
  assert.deepEqual(await todo(participation), start, 'the refusal changes nothing');

  // --- 1. Later, past the next workout: it steps over it, the others keep their dates. ---
  const undoLater = await moveOne(participation, p[1].id, 5);
  assert.deepEqual(await todo(participation), ['Дом 1 +0', 'Дом 2 +4', 'Зал 1 +5', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await consistent(participation, 'one workout later');
  // «Вернуть».
  await arrange(undoLater);
  assert.deepEqual(await todo(participation), start, '«Вернуть» puts the workout back');
  assert.deepEqual((await plan(participation)).map((row) => row.id), p.map((row) => row.id), 'and every workout back in its place');

  // --- 2. Far ahead, past several workouts. ---
  const undoFar = await moveOne(participation, p[1].id, 13);
  assert.deepEqual(await todo(participation), ['Дом 1 +0', 'Дом 2 +4', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 1 +13', 'Зал 2 +14']);
  await consistent(participation, 'one workout far ahead');
  await arrange(undoFar);
  assert.deepEqual(await todo(participation), start);

  // --- 3. Earlier, before the previous workout. ---
  const undoEarlier = await moveOne(participation, p[3].id, 1);
  assert.deepEqual(await todo(participation), ['Дом 1 +0', 'Зал 2 +1', 'Зал 1 +2', 'Дом 2 +4', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await consistent(participation, 'one workout earlier');
  await arrange(undoEarlier);
  assert.deepEqual(await todo(participation), start);

  // --- 4. On the day of another workout: two on one day, in the order they had (#140). ---
  const undoSameDay = await moveOne(participation, p[1].id, 4);
  assert.deepEqual(await todo(participation), ['Дом 1 +0', 'Зал 1 +4', 'Дом 2 +4', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await consistent(participation, 'two workouts on one day');
  await arrange(undoSameDay);
  assert.deepEqual(await todo(participation), start);

  // --- 5. The first workout of the program: the program starts on its new day; the undo returns that too. ---
  const startBefore = await startDate(participation);
  const undoFirst = await moveOne(participation, p[0].id, 1);
  assert.deepEqual((await todo(participation)).slice(0, 2), ['Дом 1 +1', 'Зал 1 +2']);
  assert.equal(await startDate(participation), await day(1), 'the program starts with its first workout');
  await arrange(undoFirst);
  assert.equal(await startDate(participation), startBefore);
  assert.deepEqual(await todo(participation), start);

  // --- 6. «Эту и все оставшиеся» is the server's own move; «Вернуть» is the plan as it was. ---
  const before = { user_program_id: participation, start_date: startBefore, workouts: tailBeforeMove(await rowsOfApp(participation), p[2].id) };
  assert.deepEqual(before.workouts.map((row) => row.sequence_number), [3, 4, 5, 6, 7, 8], 'the undo holds that workout and the ones after it');
  await rescheduleScoped(p[2].id, 7, 'tail');
  assert.deepEqual(await todo(participation), ['Дом 1 +0', 'Зал 1 +2', 'Дом 2 +7', 'Зал 2 +9', 'Дом 1 +11', 'Зал 1 +13', 'Дом 2 +15', 'Зал 2 +17']);
  await arrange(before);
  assert.deepEqual(await todo(participation), start, '«Вернуть» after «все оставшиеся»');

  // --- 7. The workout going on keeps its day; the others move around it. ---
  const session = await scalar('select start_workout($1) value', [p[0].id]);
  const runningMove = singleMoveArrangement(await rowsOfApp(participation), p[0].id, await day(3));
  await rejects(arrange({ user_program_id: participation, start_date: null, workouts: runningMove }), /Cannot move the workout that is going on/, 'the workout going on is not moved');
  assert.deepEqual(await todo(participation), start, 'the refusal changes nothing');
  const undoDuring = await moveOne(participation, p[1].id, 5);
  assert.deepEqual((await todo(participation)).slice(0, 4), ['Дом 1 +0', 'Дом 2 +4', 'Зал 1 +5', 'Зал 2 +6'], 'another workout moves during it');
  await arrange(undoDuring);
  // It is finished on its day; the plan after a done workout moves the same way.
  await q('select complete_workout($1)', [session]);
  const left = start.slice(1);
  assert.deepEqual(await todo(participation), left);
  const undoAfterDone = await moveOne(participation, p[1].id, 5);
  assert.deepEqual((await todo(participation)).slice(0, 3), ['Дом 2 +4', 'Зал 1 +5', 'Зал 2 +6']);
  assert.deepEqual((await plan(participation))[0], { ...p[0], status: 'completed' }, 'the done workout is not touched');
  await arrange(undoAfterDone);
  assert.deepEqual(await todo(participation), left);

  // --- 8. A workout done in the meantime (on another phone) is not moved back into the plan. ---
  const stale = singleMoveArrangement(await rowsOfApp(participation), p[1].id, await day(5));
  await asAdmin(() => db.query("update scheduled_workouts set status = 'completed' where id = $1", [p[7].id]));
  await rejects(arrange({ user_program_id: participation, start_date: null, workouts: stale }), /not found in the current plan/, 'a plan read before that is refused');
  assert.deepEqual(await todo(participation), left.slice(0, -1), 'and changes nothing');

  // --- 9. Nobody else moves the workouts of this plan. ---
  const fresh = singleMoveArrangement(await rowsOfApp(participation), p[1].id, await day(5));
  await login(bob);
  await rejects(arrange({ user_program_id: participation, start_date: null, workouts: fresh }), /not found/, 'another person cannot move them');
  await login(alice);
  assert.deepEqual((await todo(participation)).slice(0, 3), ['Зал 1 +2', 'Дом 2 +4', 'Зал 2 +6']);

  // --- The arrangement itself. ---
  const rows = [
    { id: 'a', sequence_number: 3, scheduled_date: '2026-12-24', status: 'scheduled' },
    { id: 'b', sequence_number: 4, scheduled_date: '2026-12-26', status: 'scheduled' },
    { id: 'c', sequence_number: 6, scheduled_date: '2026-12-29', status: 'scheduled' },
    { id: 'x', sequence_number: 5, scheduled_date: '2026-12-27', status: 'skipped' },
  ];
  assert.deepEqual(singleMoveArrangement(rows, 'a', '2026-12-30').map((row) => `${row.id}:${row.sequence_number}:${row.scheduled_date}`),
    ['b:3:2026-12-26', 'c:4:2026-12-29', 'a:6:2026-12-30'], 'the workouts still to do keep the numbers of the plan; a skipped one is left alone');
  assert.equal(singleMoveArrangement(rows, 'x', '2026-12-30'), null, 'a workout that is not still to do is not arranged');
  assert.equal(singleMoveArrangement(rows, 'nobody', '2026-12-30'), null);
  assert.deepEqual(tailBeforeMove(rows, 'b').map((row) => row.id), ['b', 'c']);

  console.log('Moving one workout to another date passed: later, far ahead, earlier, onto a taken day, the first workout, the tail and «Вернуть» for each; the workout going on stays.');
} finally {
  await db.close();
}
