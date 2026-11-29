// Swapping two workouts in the schedule of a running program.
//   * Before, a workout could only be moved to another date, which re-laid everything after it.
//   * swap_scheduled_workouts makes two not-yet-done workouts trade dates and places in the order.
//   * A later save of the program must keep the swap: it picks the template workout by plan
//     position, no longer by the place in the order.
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
].map((name) => read(`../supabase/migrations/${name}`));
const migration = read('../supabase/migrations/20261129170000_swap_scheduled_workouts.sql');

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

const exercise = (name) => ({ exercise_id: null, exercise_name_snapshot: name, prescription_snapshot: '2×10', sets: [{ reps: 10 }, { reps: 10 }] });
// A cycle of named workouts, one every other day, repeated twice.
const A = ['A', ['a1', 'a2']];
const B = ['B', ['b1']];
const C = ['C', ['c1', 'c2', 'c3']];
const program = (workouts = [A, B, C]) => ({
  name: 'Программа', week_count: 1, structure_mode: 'cycle', cycle_repeat_count: 2, schedule_mode: 'custom',
  weeks: [{ workouts: workouts.map(([name, exercises]) => ({ name, rest_days_after: 1, exercises: exercises.map(exercise) })) }],
});
const createAndStart = async (payload = program()) => {
  const programId = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(payload)]);
  const participationId = await scalar('select start_program($1,current_date) value', [programId]);
  return { programId, participationId };
};
const save = (programId, payload) => q('select update_program_with_schedule($1,$2::jsonb)', [programId, JSON.stringify(payload)]);
const swap = (firstId, secondId) => scalar('select swap_scheduled_workouts($1,$2) value', [firstId, secondId]);
const moveWithTail = (workoutId, date) => scalar('select reschedule_scheduled_workout($1, $2::date) value', [workoutId, date]);
const move = (workoutId, date, scope) => scalar('select reschedule_scheduled_workout_scoped($1, $2::date, $3) value', [workoutId, date, scope]);
// The plan in the order the «График» tab shows it.
const plan = (participationId) => q(`
  select sw.id, sw.sequence_number::int seq, sw.plan_position::int pos, sw.workout_name name, sw.status,
    sw.scheduled_date::text date, sw.cycle_number::int cycle,
    coalesce((select json_agg(swe.exercise_name_snapshot order by swe.position)
      from scheduled_workout_exercises swe where swe.scheduled_workout_id = sw.id), '[]') exercises
  from scheduled_workouts sw where sw.user_program_id = $1 order by sw.sequence_number`, [participationId]);
const column = async (participationId, key) => (await plan(participationId)).map((row) => row[key]);
const positions = async (participationId) => (await plan(participationId)).map((row) => row.pos ?? row.seq);
// Rows of a workout's plan with their IDs, to prove a swap does not rewrite them.
const contentOf = (workoutId) => q(`select swe.id, swe.exercise_name_snapshot name, swe.position::int position,
    (select json_agg(json_build_object('id', ss.id, 'reps', ss.planned_reps) order by ss.set_number) from scheduled_sets ss where ss.scheduled_workout_exercise_id = swe.id) sets
  from scheduled_workout_exercises swe where swe.scheduled_workout_id = $1 order by swe.position`, [workoutId]);
const twiceEach = (names) => names.flatMap((name) => [name, name]).sort();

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
  for (const sql of migrationsBefore) await db.exec(sql);

  await login(alice);
  const day = (offset) => scalar('select (current_date + $1::int)::text value', [offset]);
  const everyOtherDay = [await day(0), await day(2), await day(4), await day(6), await day(8), await day(10)];

  // --- Before: the only way to change the order is a move, and it shifts the rest of the plan. ---
  const before = await createAndStart();
  const beforePlan = await q('select id, workout_name name, scheduled_date::text date from scheduled_workouts where user_program_id = $1 order by sequence_number', [before.participationId]);
  assert.deepEqual(beforePlan.map((row) => row.name), ['A', 'B', 'C', 'A', 'B', 'C']);
  assert.deepEqual(beforePlan.map((row) => row.date), everyOtherDay);
  await rejects(swap(beforePlan[0].id, beforePlan[1].id), /swap_scheduled_workouts.* does not exist/, 'before: there is no swap');
  await moveWithTail(beforePlan[0].id, await day(1));
  assert.deepEqual((await q('select scheduled_date::text date from scheduled_workouts where user_program_id = $1 order by sequence_number', [before.participationId])).map((row) => row.date), [await day(1), await day(3), await day(5), await day(7), await day(9), await day(11)],
    'before: moving one workout moves every workout after it');

  await asAdmin(() => db.exec(migration));

  // --- 1. Two workouts trade places; nothing else moves. ---
  const first = await createAndStart();
  const start = await plan(first.participationId);
  const [a1, b1, c1, a2, , c2] = start;
  const a1Content = await contentOf(a1.id);
  const b1Content = await contentOf(b1.id);
  const startDate = await scalar('select start_date::text value from user_programs where id = $1', [first.participationId]);
  assert.equal(await swap(a1.id, b1.id), a1.id);
  let now = await plan(first.participationId);
  assert.deepEqual(now.map((row) => row.name), ['B', 'A', 'C', 'A', 'B', 'C'], 'the two workouts changed places');
  assert.deepEqual(now.map((row) => row.date), everyOtherDay, 'the dates of the plan are the same');
  assert.deepEqual(now.map((row) => row.seq), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(now.slice(0, 2).map((row) => row.id), [b1.id, a1.id], 'the rows moved, they were not rewritten');
  assert.deepEqual(now.slice(0, 2).map((row) => row.exercises), [['b1'], ['a1', 'a2']], 'each workout keeps its exercises');
  assert.deepEqual(await contentOf(a1.id), a1Content, 'exercise and set rows are untouched');
  assert.deepEqual(await contentOf(b1.id), b1Content);
  assert.deepEqual(now.map((row) => row.pos), [2, 1, null, null, null, null], 'only the swapped workouts remember their plan position');
  assert.deepEqual(now.map((row) => row.cycle), [1, 1, 1, 2, 2, 2]);
  assert.equal(await scalar('select start_date::text value from user_programs where id = $1', [first.participationId]), startDate, 'the program still starts on the same day');

  // Swapping back restores the plan.
  await swap(a1.id, b1.id);
  assert.deepEqual(await column(first.participationId, 'name'), ['A', 'B', 'C', 'A', 'B', 'C']);
  assert.deepEqual(await column(first.participationId, 'id'), start.map((row) => row.id));
  assert.deepEqual(await positions(first.participationId), [1, 2, 3, 4, 5, 6]);

  // Any two workouts still to do, not only neighbours; the order of the arguments does not matter.
  await swap(c2.id, a1.id);
  now = await plan(first.participationId);
  assert.deepEqual(now.map((row) => row.name), ['C', 'B', 'C', 'A', 'B', 'A']);
  assert.deepEqual(now.map((row) => row.date), everyOtherDay);
  assert.deepEqual(now.map((row) => row.cycle), [2, 1, 1, 2, 2, 1], 'a workout keeps the cycle it belongs to');
  // A swapped workout can be swapped again.
  await swap(c2.id, c1.id);
  await swap(a2.id, a1.id);
  now = await plan(first.participationId);
  assert.deepEqual(now.map((row) => row.id), [c1.id, b1.id, c2.id, a1.id, start[4].id, a2.id]);
  assert.deepEqual(now.map((row) => row.pos ?? row.seq), [3, 2, 6, 1, 5, 4], 'every plan position is still held once');
  assert.deepEqual(now.map((row) => row.date), everyOtherDay);

  // --- 2. What cannot be swapped. A refused swap changes nothing. ---
  const second = await createAndStart();
  const other = await createAndStart();
  const rows = await plan(second.participationId);
  const otherRows = await plan(other.participationId);
  const untouched = async (label) => assert.deepEqual(await plan(second.participationId), rows, label);
  await rejects(swap(rows[0].id, rows[0].id), /Two different workouts are required/, 'a workout with itself');
  await rejects(swap(rows[0].id, null), /Two different workouts are required/, 'no second workout');
  await rejects(swap(rows[0].id, otherRows[1].id), /scheduled workout not found/, 'workouts of two programs');
  await rejects(swap(otherRows[1].id, rows[0].id), /scheduled workout not found/, 'in either order');
  await rejects(swap(rows[0].id, '00000000-0000-4000-8000-00000000ffff'), /scheduled workout not found/, 'an unknown workout');
  await login(bob);
  await rejects(swap(rows[0].id, rows[1].id), /scheduled workout not found/, 'another user\'s plan');
  await login(alice);
  await untouched('refused swaps leave the plan alone');

  // An overdue workout: its date would land on the other workout.
  await asAdmin(() => db.query('update scheduled_workouts set scheduled_date = current_date - 1 where id = $1', [rows[0].id]));
  await rejects(swap(rows[0].id, rows[1].id), /Cannot swap an overdue workout/, 'an overdue workout');
  await rejects(swap(rows[1].id, rows[0].id), /Cannot swap an overdue workout/, 'in either order');
  await asAdmin(() => db.query('update scheduled_workouts set scheduled_date = current_date where id = $1', [rows[0].id]));
  await untouched('an overdue refusal leaves the plan alone');

  // During a workout the plan is closed, as it is for a move.
  const session = await scalar('select start_workout($1) value', [rows[0].id]);
  await rejects(swap(rows[1].id, rows[2].id), /Cannot swap during an active workout/, 'while a workout is going');
  await q('select complete_workout($1)', [session]);
  await rejects(swap(rows[0].id, rows[1].id), /scheduled workout not found/, 'a completed workout');
  await q('select skip_scheduled_workout($1)', [rows[1].id]);
  await rejects(swap(rows[1].id, rows[2].id), /scheduled workout not found/, 'a skipped workout');
  // A workout left unfinished is recorded as skipped.
  await asAdmin(() => db.query('update scheduled_workouts set scheduled_date = current_date where id = $1', [rows[2].id]));
  await q('select abandon_workout($1)', [await scalar('select start_workout($1) value', [rows[2].id])]);
  await rejects(swap(rows[2].id, rows[3].id), /scheduled workout not found/, 'a workout left unfinished');
  // The workouts still to do are swapped around the ones with an outcome.
  await swap(rows[3].id, rows[5].id);
  now = await plan(second.participationId);
  assert.deepEqual(now.map((row) => row.name), ['A', 'B', 'C', 'C', 'B', 'A']);
  assert.deepEqual(now.map((row) => row.id), [rows[0].id, rows[1].id, rows[2].id, rows[5].id, rows[4].id, rows[3].id]);
  assert.deepEqual(now.map((row) => row.status), ['completed', 'skipped', 'skipped', 'scheduled', 'scheduled', 'scheduled']);
  assert.deepEqual(now.slice(3).map((row) => row.date), rows.slice(3).map((row) => row.date));
  await q('select pause_program($1)', [second.participationId]);
  await rejects(swap(rows[3].id, rows[4].id), /scheduled workout not found/, 'a paused program');

  // --- 3. The reported use: today's workout is swapped with the next one and done. ---
  const third = await createAndStart();
  const [todayA, nextB] = await plan(third.participationId);
  await swap(todayA.id, nextB.id);
  const bSession = await scalar('select start_workout($1) value', [nextB.id]);
  assert.deepEqual(await q('select exercise_name_snapshot name from workout_session_exercises where workout_session_id = $1 order by position', [bSession]),
    [{ name: 'b1' }], 'the workout started today is B');
  await q('select complete_workout($1)', [bSession]);

  // Saving the program keeps the swap. Picking the template workout by the place in the order
  // would turn the remaining workout of this pair into a second B and lose A.
  await save(third.programId, program([['A', ['a1', 'a2', 'a3']], ['B', ['b1', 'b9']], C]));
  now = await plan(third.participationId);
  assert.deepEqual(now.map((row) => row.name), ['B', 'A', 'C', 'A', 'B', 'C'], 'after a save the swapped workouts stay swapped');
  assert.deepEqual(now.map((row) => row.status), ['completed', 'scheduled', 'scheduled', 'scheduled', 'scheduled', 'scheduled']);
  assert.deepEqual(now.map((row) => row.id).slice(0, 2), [nextB.id, todayA.id]);
  assert.deepEqual(now.map((row) => row.exercises), [['b1'], ['a1', 'a2', 'a3'], ['c1', 'c2', 'c3'], ['a1', 'a2', 'a3'], ['b1', 'b9'], ['c1', 'c2', 'c3']],
    'the done workout keeps its snapshot, the others follow the edit');
  assert.deepEqual(now.map((row) => row.cycle), [1, 1, 1, 2, 2, 2]);
  assert.deepEqual(now.map((row) => row.date), everyOtherDay);

  // Moves keep working on the swapped plan: dates follow the order, the workouts stay where they are.
  await moveWithTail(todayA.id, await day(3));
  assert.deepEqual(await column(third.participationId, 'date'), [await day(0), await day(3), await day(5), await day(7), await day(9), await day(11)]);
  await move(todayA.id, await day(1), 'single');
  assert.deepEqual(await column(third.participationId, 'date'), [await day(0), await day(1), await day(5), await day(7), await day(9), await day(11)]);
  await rejects(move(todayA.id, await day(6), 'single'), /cannot be after the next workout/, 'a single move still stops at the next workout');
  assert.deepEqual(await column(third.participationId, 'name'), ['B', 'A', 'C', 'A', 'B', 'C']);

  // --- 4. The cycle grows or shrinks after a swap: every plan position is still there once. ---
  const fourth = await createAndStart(program([A, B]));
  let four = await plan(fourth.participationId);
  await swap(four[0].id, four[3].id);
  assert.deepEqual(await column(fourth.participationId, 'name'), ['B', 'B', 'A', 'A']);
  await save(fourth.programId, program([A, B, C]));
  four = await plan(fourth.participationId);
  assert.deepEqual(four.map((row) => row.seq), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(four.map((row) => row.pos ?? row.seq), [4, 2, 3, 1, 5, 6]);
  assert.deepEqual(four.map((row) => row.name), ['A', 'B', 'C', 'A', 'B', 'C'], 'each position holds the workout of the new cycle');
  assert.deepEqual(four.map((row) => row.cycle), [2, 1, 1, 1, 2, 2]);
  assert.deepEqual(four.map((row) => row.exercises.length), [2, 1, 3, 2, 1, 3]);

  const fifth = await createAndStart();
  let five = await plan(fifth.participationId);
  await swap(five[1].id, five[5].id);
  assert.deepEqual(await column(fifth.participationId, 'name'), ['A', 'C', 'C', 'A', 'B', 'B']);
  await save(fifth.programId, program([A, B]));
  five = await plan(fifth.participationId);
  assert.deepEqual(five.map((row) => row.pos ?? row.seq).sort(), [1, 2, 3, 4], 'the four positions of the shorter plan, each once');
  assert.deepEqual(five.map((row) => row.name).sort(), twiceEach(['A', 'B']));
  assert.deepEqual(five.map((row) => row.name), ['A', 'A', 'B', 'B'], 'the workout swapped to the end is still the B of the first cycle');
  // Growing again: a new position whose place in the order is taken goes to the end.
  await save(fifth.programId, program([A, B, C]));
  five = await plan(fifth.participationId);
  assert.deepEqual(five.map((row) => row.pos ?? row.seq).sort(), [1, 2, 3, 4, 5, 6]);
  assert.equal(new Set(five.map((row) => row.seq)).size, 6, 'no two workouts share a place in the order');
  assert.deepEqual(five.map((row) => row.name).sort(), twiceEach(['A', 'B', 'C']), 'two of each workout, none lost or doubled');
  assert.deepEqual(five.map((row) => row.date), [...five.map((row) => row.date)].sort(), 'the dates follow the order');
  assert.ok(five.every((row) => row.date >= everyOtherDay[0]));
  for (const row of five) assert.equal(row.exercises.length, { A: 2, B: 1, C: 3 }[row.name], `${row.name} has its own exercises`);

  // --- 5. A plan that was never swapped is rebuilt exactly as before. ---
  const plain = await createAndStart();
  await save(plain.programId, program([A, B, C, ['D', ['d1']]]));
  let plainPlan = await plan(plain.participationId);
  assert.deepEqual(plainPlan.map((row) => row.name), ['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D']);
  assert.deepEqual(plainPlan.map((row) => row.seq), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(plainPlan.map((row) => row.cycle), [1, 1, 1, 1, 2, 2, 2, 2]);
  assert.ok(plainPlan.every((row) => row.pos === null), 'no plan position is stored without a swap');
  await save(plain.programId, program([A, B]));
  plainPlan = await plan(plain.participationId);
  assert.deepEqual(plainPlan.map((row) => row.name), ['A', 'B', 'A', 'B']);
  assert.deepEqual(plainPlan.map((row) => row.seq), [1, 2, 3, 4]);
  assert.deepEqual(plainPlan.map((row) => row.date), everyOtherDay.slice(0, 4));
  assert.ok(plainPlan.every((row) => row.pos === null));

  // --- 6. Settings and access of the functions. ---
  assert.deepEqual(await asAdmin(() => q(`select p.proname name, p.prosecdef definer, p.proconfig config,
      has_function_privilege('authenticated', p.oid, 'execute') auth, has_function_privilege('anon', p.oid, 'execute') anon
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('swap_scheduled_workouts','update_program_with_schedule')
    order by p.proname`)),
  ['swap_scheduled_workouts', 'update_program_with_schedule'].map((name) => ({ name, definer: false, config: ['search_path=""'], auth: true, anon: false })));

  console.log('Swap of scheduled workouts passed: two workouts trade places, refusals, program saves keep the swap, growing and shrinking cycles.');
} finally {
  await db.close();
}
