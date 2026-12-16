// Issue #223: the order of the workouts of a running program is changed freely.
//   * Before, a skipped workout kept its day: the next one could not be started, and after two
//     skips it could not even be moved to today. First reproduced on the functions as they were.
//   * move_scheduled_workout puts a workout in the place of another one, do_scheduled_workout_today
//     puts it on today, skip_scheduled_workouts skips some and moves the rest up,
//     arrange_scheduled_workouts undoes any of them.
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
].map((name) => read(`../supabase/migrations/${name}`));
const migration = read('../supabase/migrations/20261216180000_flexible_workout_order.sql');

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

// The plan of the issue: workouts at home and in the gym take turns, one every other day.
const exercise = (name) => ({ exercise_id: null, exercise_name_snapshot: name, prescription_snapshot: '2×10', sets: [{ reps: 10 }, { reps: 10 }] });
const CYCLE = ['Дом 1', 'Зал 1', 'Дом 2', 'Зал 2'];
const program = (names = CYCLE, extra = {}) => ({
  name: 'Программа', week_count: 1, structure_mode: 'cycle', cycle_repeat_count: 2, schedule_mode: 'custom', ...extra,
  weeks: [{ workouts: names.map((name) => ({ name, rest_days_after: 1, exercises: [exercise(`${name}: упражнение`)] })) }],
});
const createAndStart = async (payload = program(), start = 0) => {
  const programId = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(payload)]);
  const participationId = await scalar('select start_program($1,current_date + $2::int) value', [programId, start]);
  return { programId, participationId };
};
const save = (programId, payload) => q('select update_program_with_schedule($1,$2::jsonb)', [programId, JSON.stringify(payload)]);
const move = (workoutId, targetId) => scalar('select move_scheduled_workout($1,$2) value', [workoutId, targetId]);
const doToday = (workoutId) => scalar('select do_scheduled_workout_today($1) value', [workoutId]);
const skip = (...ids) => scalar('select skip_scheduled_workouts($1::uuid[]) value', [ids]);
const undo = (arrangement) => scalar('select arrange_scheduled_workouts($1::jsonb) value', [JSON.stringify(arrangement)]);
const start = (workoutId) => scalar('select start_workout($1) value', [workoutId]);
const complete = async (workoutId) => q('select complete_workout($1)', [await start(workoutId)]);
const reschedule = (workoutId, offset) => scalar('select reschedule_scheduled_workout($1, current_date + $2::int) value', [workoutId, offset]);
const rescheduleScoped = (workoutId, offset, scope) => scalar('select reschedule_scheduled_workout_scoped($1, current_date + $2::int, $3) value', [workoutId, offset, scope]);
// `day` counts from today, `exercise` proves that a workout keeps its content.
const plan = (participationId) => q(`
  select sw.id, sw.sequence_number::int seq, sw.workout_name name, sw.status, (sw.scheduled_date - current_date)::int as day, sw.cycle_number::int cycle,
    (select min(swe.exercise_name_snapshot) from scheduled_workout_exercises swe where swe.scheduled_workout_id = sw.id) exercise
  from scheduled_workouts sw where sw.user_program_id = $1 order by sw.sequence_number`, [participationId]);
const todo = async (participationId) => (await plan(participationId)).filter((row) => row.status === 'scheduled').map((row) => `${row.name} +${row.day}`);
const shiftDay = (workoutId, offset) => asAdmin(() => db.query('update scheduled_workouts set scheduled_date = current_date + $2::int where id = $1', [workoutId, offset]));
// What must hold after every change: places unique and in the order of the dates, content in place.
const consistent = async (participationId, label) => {
  const rows = await plan(participationId);
  assert.deepEqual(rows.map((row) => row.day), rows.map((row) => row.day).sort((a, b) => a - b), `${label}: the order follows the dates`);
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
  for (const sql of migrationsBefore) await db.exec(sql);
  await login(alice);

  // --- Before: the situation of the issue is a dead end. ---
  const old = await createAndStart();
  const oldPlan = await plan(old.participationId);
  await q('select skip_scheduled_workout($1)', [oldPlan[0].id]);
  await rejects(start(oldPlan[1].id), /Future workout cannot be started/, 'before: the next workout cannot be started after a skip');
  await q('select skip_scheduled_workout($1)', [oldPlan[1].id]);
  await rejects(rescheduleScoped(oldPlan[2].id, 0, 'single'), /before the previous workout/, 'before: after two skips it cannot be moved to today');
  await rejects(reschedule(oldPlan[2].id, 0), /before the previous workout/, 'before: nor with the rest of the plan');

  await asAdmin(() => db.exec(migration));

  // The plan left in that state by the old version is no dead end any more.
  await doToday(oldPlan[2].id);
  assert.deepEqual(await todo(old.participationId), ['Дом 2 +0', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await q('select abandon_workout($1)', [await start(oldPlan[2].id)]);

  // --- 1. Another workout today: it takes today, the others shift by one, the dates stay. ---
  const first = await createAndStart();
  const start1 = await plan(first.participationId);
  assert.deepEqual(await todo(first.participationId), ['Дом 1 +0', 'Зал 1 +2', 'Дом 2 +4', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  const undoToday = await doToday(start1[3].id);
  assert.deepEqual(await todo(first.participationId), ['Зал 2 +0', 'Дом 1 +2', 'Зал 1 +4', 'Дом 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await consistent(first.participationId, 'another workout today');
  assert.deepEqual((await plan(first.participationId)).map((row) => row.seq), [1, 2, 3, 4, 5, 6, 7, 8]);
  // Undo returns every workout to its place; undoing the undo repeats the change.
  const redo = await undo(undoToday);
  assert.deepEqual(await plan(first.participationId), start1, 'undo restores the plan');
  assert.equal(await scalar('select count(*)::int value from scheduled_workouts where user_program_id = $1 and plan_position is not null', [first.participationId]), 0, 'and leaves no trace');
  await undo(redo);
  assert.equal((await todo(first.participationId))[0], 'Зал 2 +0');
  await complete(start1[3].id);

  // A save of the program keeps the new order.
  await save(first.programId, program());
  assert.deepEqual(await todo(first.participationId), ['Дом 1 +2', 'Зал 1 +4', 'Дом 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await consistent(first.participationId, 'a save after a change of order');

  // Today is free now (its workout is done): the chosen workout moves to today, the others keep their dates.
  const free = await plan(first.participationId);
  const undoFree = await doToday(free[2].id);
  assert.deepEqual(await todo(first.participationId), ['Зал 1 +0', 'Дом 1 +2', 'Дом 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await consistent(first.participationId, 'a free day');
  await undo(undoFree);
  assert.deepEqual(await plan(first.participationId), free);

  // --- 2. Dragging: a workout goes to the place of another one, in both directions. ---
  const second = await createAndStart();
  const p2 = await plan(second.participationId);
  await move(p2[1].id, p2[3].id);
  assert.deepEqual((await todo(second.participationId)).slice(0, 5), ['Дом 1 +0', 'Дом 2 +2', 'Зал 2 +4', 'Зал 1 +6', 'Дом 1 +8']);
  await move(p2[1].id, p2[0].id);
  assert.deepEqual((await todo(second.participationId)).slice(0, 5), ['Зал 1 +0', 'Дом 1 +2', 'Дом 2 +4', 'Зал 2 +6', 'Дом 1 +8']);
  await move(p2[7].id, p2[4].id);
  await move(p2[1].id, p2[6].id);
  assert.deepEqual(await todo(second.participationId), ['Дом 1 +0', 'Дом 2 +2', 'Зал 2 +4', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 1 +14']);
  await consistent(second.participationId, 'several moves');

  // --- 3. One skip: the following workouts move up, the last date is freed. ---
  const third = await createAndStart();
  const p3 = await plan(third.participationId);
  const one = await skip(p3[0].id);
  assert.equal(one.finished, false);
  assert.deepEqual(await todo(third.participationId), ['Зал 1 +0', 'Дом 2 +2', 'Зал 2 +4', 'Дом 1 +6', 'Зал 1 +8', 'Дом 2 +10', 'Зал 2 +12']);
  await consistent(third.participationId, 'one skip');
  await undo(one.undo);
  assert.deepEqual(await plan(third.participationId), p3, 'a skip is undone');
  // A later workout: the ones before it stay, the ones after it move up. It stands next to the history.
  await skip(p3[2].id);
  assert.deepEqual(await todo(third.participationId), ['Дом 1 +0', 'Зал 1 +2', 'Зал 2 +4', 'Дом 1 +6', 'Зал 1 +8', 'Дом 2 +10', 'Зал 2 +12']);
  assert.deepEqual((await plan(third.participationId)).slice(0, 2).map((row) => [row.name, row.status, row.day]), [['Дом 2', 'skipped', 0], ['Дом 1', 'scheduled', 0]]);
  await consistent(third.participationId, 'a later skip');
  // Two more in a row, then the next workout is started today: the dead end of the issue.
  await skip(p3[0].id);
  await skip(p3[1].id);
  const running = await start(p3[3].id);
  await rejects(skip(p3[4].id), /during an active workout/, 'the plan is closed during a workout');
  await rejects(move(p3[5].id, p3[4].id), /during an active workout/, 'for a move too');
  await rejects(doToday(p3[5].id), /during an active workout/, 'and for a change of today');
  await q('select abandon_workout($1)', [running]);

  // --- 4. The wish of the issue: no more workouts at home. ---
  const fourth = await createAndStart();
  const p4 = await plan(fourth.participationId);
  const home = p4.filter((row) => row.name.startsWith('Дом')).map((row) => row.id);
  const gone = await skip(...home);
  assert.deepEqual(await todo(fourth.participationId), ['Зал 1 +0', 'Зал 2 +2', 'Зал 1 +4', 'Зал 2 +6']);
  assert.deepEqual((await plan(fourth.participationId)).map((row) => row.status), [...Array(4).fill('skipped'), ...Array(4).fill('scheduled')]);
  await consistent(fourth.participationId, 'skips to the end of the program');
  await undo(gone.undo);
  assert.deepEqual(await plan(fourth.participationId), p4, 'all of them are undone at once');
  await skip(...home);
  // Saving the program neither brings them back nor pushes today's workout away.
  await save(fourth.programId, program());
  assert.deepEqual(await todo(fourth.participationId), ['Зал 1 +0', 'Зал 2 +2', 'Зал 1 +4', 'Зал 2 +6'], 'a save keeps the plan');
  await consistent(fourth.participationId, 'a save after the skips');
  // A move to another date brings none of them back either, and they take no day in the rhythm.
  const gym = p4.filter((row) => row.name.startsWith('Зал')).map((row) => row.id);
  await reschedule(gym[0], 1);
  assert.deepEqual(await todo(fourth.participationId), ['Зал 1 +1', 'Зал 2 +3', 'Зал 1 +5', 'Зал 2 +7']);
  await rescheduleScoped(gym[0], 0, 'tail');
  assert.deepEqual(await todo(fourth.participationId), ['Зал 1 +0', 'Зал 2 +2', 'Зал 1 +4', 'Зал 2 +6']);
  // Only the skipped workout that is moved itself returns to the plan.
  await rescheduleScoped(home[0], 0, 'single');
  assert.deepEqual(await todo(fourth.participationId), ['Дом 1 +0', 'Зал 1 +0', 'Зал 2 +2', 'Зал 1 +4', 'Зал 2 +6']);
  for (const id of [home[0], ...gym]) { await shiftDay(id, 0); await complete(id); }
  assert.equal(await scalar('select status value from user_programs where id = $1', [fourth.participationId]), 'completed', 'the shorter program finishes');

  // --- 5. Workouts left undone in the past. ---
  const fifth = await createAndStart();
  const p5 = await plan(fifth.participationId);
  await shiftDay(p5[0].id, -4);
  await shiftDay(p5[1].id, -2);
  // Skipping one frees no day: the plan ahead stays.
  const past = await skip(p5[0].id);
  assert.deepEqual(await todo(fifth.participationId), ['Зал 1 +-2', 'Дом 2 +4', 'Зал 2 +6', 'Дом 1 +8', 'Зал 1 +10', 'Дом 2 +12', 'Зал 2 +14']);
  await undo(past.undo);
  // Doing the first of them today: it stands after the other one, whose day is earlier.
  await doToday(p5[0].id);
  assert.deepEqual((await todo(fifth.participationId)).slice(0, 3), ['Зал 1 +-2', 'Дом 1 +0', 'Дом 2 +4']);
  await consistent(fifth.participationId, 'an overdue workout today');
  await rejects(move(p5[1].id, p5[0].id), /overdue workout/, 'an overdue workout is not dragged');
  await rejects(move(p5[0].id, p5[1].id), /overdue workout/, 'nor is another one dragged to the past');
  // Past and future ones together.
  await skip(p5[1].id, p5[0].id, p5[4].id);
  assert.deepEqual(await todo(fifth.participationId), ['Дом 2 +0', 'Зал 2 +4', 'Зал 1 +6', 'Дом 2 +8', 'Зал 2 +10']);
  await consistent(fifth.participationId, 'skips in the past and ahead');

  // --- 6. A program that starts later begins today; undo returns its start. ---
  const sixth = await createAndStart(program(), 5);
  const p6 = await plan(sixth.participationId);
  const startDay = () => scalar('select (start_date - current_date)::int value from user_programs where id = $1', [sixth.participationId]);
  const undoStart = await doToday(p6[1].id);
  assert.equal(await startDay(), 0);
  assert.deepEqual((await todo(sixth.participationId)).slice(0, 3), ['Зал 1 +0', 'Дом 1 +5', 'Дом 2 +9']);
  await undo(undoStart);
  assert.equal(await startDay(), 5);
  assert.deepEqual(await plan(sixth.participationId), p6);

  // --- 7. Skipping the last workout finishes the program, and that has no undo. ---
  const seventh = await createAndStart(program(['Зал 1'], { cycle_repeat_count: 1 }));
  assert.deepEqual(await skip((await plan(seventh.participationId))[0].id), { finished: true, undo: null });
  assert.equal(await scalar('select status value from user_programs where id = $1', [seventh.participationId]), 'completed');

  // --- 8. Refusals change nothing. ---
  const eighth = await createAndStart();
  const p8 = await plan(eighth.participationId);
  const ninth = await createAndStart();
  const p9 = await plan(ninth.participationId);
  const arrangement = await doToday(p8[1].id);
  await undo(arrangement);
  await rejects(move(p8[0].id, p8[0].id), /Two different workouts are required/, 'a workout onto itself');
  await rejects(move(p8[0].id, p9[1].id), /scheduled workout not found/, 'a workout of another program');
  await rejects(skip(p8[0].id, p9[0].id), /scheduled workout not found/, 'skips in two programs');
  await rejects(skip(), /scheduled workout not found/, 'no workout to skip');
  await rejects(scalar('select do_scheduled_workout_today($1, current_date + 3) value', [p8[1].id]), /Invalid current date/, 'a day that is nobody\'s today');
  const broken = (change) => undo({ ...arrangement, workouts: arrangement.workouts.map((row, index) => (index ? row : { ...row, ...change })) });
  await rejects(broken({ status: 'completed' }), /Invalid schedule arrangement/, 'an undo cannot complete a workout');
  await rejects(broken({ scheduled_date: null }), /Invalid schedule arrangement/, 'nor lose a date');
  await rejects(broken({ sequence_number: 40 }), /not found in the current plan/, 'nor take a foreign place');
  await rejects(broken({ id: p9[0].id }), /not found in the current plan/, 'nor touch another program');
  await login(bob);
  await rejects(doToday(p8[1].id), /scheduled workout not found/, 'the plan of another user');
  await rejects(skip(p8[1].id), /scheduled workout not found/, 'is not skipped');
  await rejects(undo(arrangement), /participation not found/, 'and not rearranged');
  await login(alice);
  assert.deepEqual(await plan(eighth.participationId), p8);
  assert.deepEqual(await plan(ninth.participationId), p9);
  // A workout done in the meantime is not undone.
  await doToday(p8[1].id);
  await complete(p8[1].id);
  await rejects(undo(arrangement), /not found in the current plan/, 'a finished workout stays finished');

  // --- 9. A day ahead of the server: after midnight on the phone. ---
  const tenth = await createAndStart();
  const p10 = await plan(tenth.participationId);
  await scalar('select do_scheduled_workout_today($1, current_date + 1) value', [p10[2].id]);
  assert.deepEqual((await todo(tenth.participationId)).slice(0, 3), ['Дом 1 +0', 'Дом 2 +1', 'Зал 1 +2'], 'yesterday\'s workout stays in the past');

  // --- 10. A program on Monday, Wednesday and Friday keeps its days through skips and saves. ---
  const weekly = program(CYCLE, { schedule_mode: 'weekly_mwf' });
  const monday = await scalar('select (8 - extract(isodow from current_date)::int) value');
  const eleventh = await createAndStart(weekly, monday);
  const p11 = await plan(eleventh.participationId);
  const days = p11.map((row) => row.day - monday);
  assert.deepEqual(days, [0, 2, 4, 7, 9, 11, 14, 16]);
  await skip(p11[0].id, p11[2].id);
  const weeklyPlan = ['Зал 1', 'Зал 2', 'Дом 1', 'Зал 1', 'Дом 2', 'Зал 2'].map((name, index) => `${name} +${days[index] + monday}`);
  assert.deepEqual(await todo(eleventh.participationId), weeklyPlan);
  await save(eleventh.programId, weekly);
  assert.deepEqual(await todo(eleventh.participationId), weeklyPlan, 'a save leaves the first workout on its Monday');

  // --- 11. Settings and access. ---
  const changed = ['arrange_scheduled_workouts', 'do_scheduled_workout_today', 'move_scheduled_workout', 'reschedule_scheduled_workout',
    'reschedule_scheduled_workout_scoped', 'skip_scheduled_workouts', 'update_program_with_schedule'];
  assert.deepEqual(await asAdmin(() => q(`select p.proname name, p.prosecdef definer, p.proconfig config,
      has_function_privilege('authenticated', p.oid, 'execute') auth, has_function_privilege('anon', p.oid, 'execute') anon
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any($1) order by p.proname`, [changed])),
  changed.map((name) => ({ name, definer: false, config: ['search_path=""'], auth: true, anon: false })));

  console.log('Flexible workout order passed: another workout today, dragging, skips that free the day, undo, program saves and refusals.');
} finally {
  await db.close();
}
