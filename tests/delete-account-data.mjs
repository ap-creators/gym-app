// Issue #313: «Не удалось удалить аккаунт» for a person who had ever started «Разовая тренировка».
// The server refused to delete the user because rows of the person still pointed at something
// that was being deleted. This check builds the tester's copy of the database (every migration
// of the repository) and deletes people with the histories that used to be refused:
//   - a one-off workout;
//   - an own exercise in a workout and in an own program;
//   - a set recorded on an own machine.
// Issue #339 adds the author of an exercise that stands in the program of another person: the author
// is deleted, the other person keeps the exercise by its name.
// After each deletion nothing of the person is left. A deletion the server still refuses changes
// nothing at all, and the keys that protect a used exercise on an ordinary day are still there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDatabase } from './smoke/database.mjs';

const { db, problems } = await buildDatabase();
assert.deepEqual(problems, [], 'every file of the schema and every migration applies to the copy');

const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
// The server deletes a user from its own connection: no role of the app and nobody signed in.
const admin = () => db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");
const login = async (id) => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]); await db.exec('set role authenticated'); };

let people = 0;
const person = async () => {
  people += 1;
  const id = `00000000-0000-4000-8000-${String(people).padStart(12, '0')}`;
  await admin();
  await db.query('insert into auth.users(id, email) values ($1, $2)', [id, `person${people}@delete.test`]);
  return id;
};

// Every column of the database that can name the person, and the rows that do.
const uuidColumns = await rows(`select table_name as t, column_name as c from information_schema.columns join information_schema.tables using (table_schema, table_name)
  where table_schema = 'public' and table_type = 'BASE TABLE' and data_type = 'uuid'`);
const traces = async (id) => {
  await admin();
  const found = await rows(uuidColumns.map(({ t, c }) => `select '${t}.${c}' as place, count(*)::int as n from public."${t}" where "${c}" = $1`).join(' union all '), [id]);
  return found.filter((row) => row.n).map((row) => row.place).sort();
};
const remove = async (id) => { await admin(); await db.query('delete from auth.users where id = $1', [id]); };
const removed = async (id, what) => {
  await remove(id);
  assert.deepEqual(await traces(id), [], `${what}: nothing of the person is left`);
  assert.deepEqual(await rows('select 1 from auth.users where id = $1', [id]), [], `${what}: the account is gone`);
};

// An exercise of the base that has a machine, and that machine.
const [{ exercise_id: baseExercise, machine_profile_id: machineProfile }] = await rows('select exercise_id, machine_profile_id from exercise_machine_profiles limit 1');
const ownExercise = async (owner, name) => {
  await admin();
  return (await rows("insert into exercises(owner_id, name, muscle_group, exercise_type, movement_type) values ($1, $2, 'Грудь', 'Базовое', 'Силовое') returning id", [owner, name]))[0].id;
};
// «Разовая тренировка» through the function the app calls, with one exercise and one done set.
const oneOffWorkout = async (user, exercise, name) => {
  await login(user);
  const [{ id: schedule }] = await rows('select start_standalone_workout(current_date) as id');
  await admin();
  const [{ id: session }] = await rows('select id from workout_sessions where scheduled_workout_id = $1', [schedule]);
  const [{ id: row }] = await rows('insert into workout_session_exercises(workout_session_id, exercise_id, exercise_name_snapshot, position) values ($1, $2, $3, 1) returning id', [session, exercise, name]);
  const [{ id: set }] = await rows('insert into performed_sets(workout_session_exercise_id, set_number, weight, reps, completed) values ($1, 1, 40, 8, true) returning id', [row]);
  return { schedule, session, set };
};
const program = async (user, exercise, name) => {
  await login(user);
  const payload = { name, description: '', week_count: 1, structure_mode: 'cycle', cycle_repeat_count: 1, schedule_mode: 'custom', categories: ['Сила'],
    weeks: [{ workouts: [{ name: 'A', rest_days_after: 1, exercises: [{ exercise_id: exercise, sets: [{ reps: 8 }] }] }] }] };
  return (await rows('select create_program_with_schedule($1::jsonb) as id', [JSON.stringify(payload)]))[0].id;
};
// «Начать программу»: its workouts land in the calendar of the person.
const start = async (user, programId) => { await login(user); await rows('select start_program($1, current_date)', [programId]); };

// ---- 1. The defect of the issue: a one-off workout, finished or not.
{
  const anna = await person();
  const { schedule } = await oneOffWorkout(anna, baseExercise, 'Из базы');
  assert.ok((await traces(anna)).includes('scheduled_workouts.standalone_owner_id'), 'the one-off workout names its owner');
  await removed(anna, 'a one-off workout');
  assert.deepEqual(await rows('select 1 from scheduled_workouts where id = $1', [schedule]), [], 'the one-off workout left with the account');
}

// ---- 2. An own exercise in a one-off workout.
{
  const boris = await person();
  const exercise = await ownExercise(boris, 'Своё упражнение в тренировке');
  await oneOffWorkout(boris, exercise, 'Своё упражнение в тренировке');
  await removed(boris, 'an own exercise in a workout');
}

// ---- 3. An own exercise in an own program with its calendar.
{
  const vera = await person();
  const exercise = await ownExercise(vera, 'Своё упражнение в программе');
  await start(vera, await program(vera, exercise, 'Своя программа'));
  const places = await traces(vera);
  assert.equal((await rows('select count(*)::int as n from scheduled_workout_exercises where exercise_id = $1', [exercise]))[0].n > 0, true, 'the calendar names the own exercise');
  for (const place of ['exercises.owner_id', 'programs.owner_id', 'user_programs.user_id']) assert.ok(places.includes(place), `${place} is among the data of the person`);
  await removed(vera, 'an own exercise in an own program');
}

// ---- 4. A set recorded on an own machine, with saved settings of the exercise.
{
  const gleb = await person();
  const { set } = await oneOffWorkout(gleb, baseExercise, 'Из базы');
  const [{ id: machine }] = await rows("insert into equipment_instances(owner_user_id, machine_profile_id, custom_name, exercise_id) values ($1, $2, 'Мой тренажёр', $3) returning id", [gleb, machineProfile, baseExercise]);
  await rows("insert into exercise_configurations(owner_user_id, exercise_id, equipment_instance_id, name) values ($1, $2, $3, 'Настройка')", [gleb, baseExercise, machine]);
  // The app writes the machine into the result of the set; the shape of a whole result is
  // checked by a trigger that is not the subject here.
  await db.exec('alter table performed_sets disable trigger user');
  await rows("update performed_sets set result_v2 = jsonb_build_object('equipment_instance_id', $2::text) where id = $1", [set, machine]);
  await db.exec('alter table performed_sets enable trigger user');
  assert.equal((await rows('select count(*)::int as n from performed_sets where result_equipment_instance_id = $1', [machine]))[0].n, 1, 'the set names the machine');
  await removed(gleb, 'a set on an own machine');
}

// ---- 5. A used exercise is still protected on an ordinary day: only the account takes it away.
{
  const dina = await person();
  const exercise = await ownExercise(dina, 'Упражнение с историей');
  await oneOffWorkout(dina, exercise, 'Упражнение с историей');
  await admin();
  await assert.rejects(db.query('delete from exercises where id = $1', [exercise]), /workout_session_exercises_exercise_id_fkey/, 'an exercise with results cannot be deleted by itself');
  await removed(dina, 'the same person, deleted as a whole');
}

// ---- 6. Issue #339: the author of an exercise that another person got with a program is deleted
// too. That person keeps the exercise by its name in the program, the calendar, the running
// workout and the history, with every set, setting and note; the author's card is gone.
const exerciseRows = async (user) => ({
  program: await rows(`select x.id, x.exercise_id, x.exercise_name_snapshot as name, x.position, x.prescription_snapshot, x.superset_group, x.configuration, (select jsonb_agg(s.reps order by s.set_number) from program_exercise_sets s where s.workout_exercise_id = x.id) as sets
    from program_workout_exercises x join program_workouts w on w.id = x.workout_id join program_weeks pw on pw.id = w.week_id join programs p on p.id = pw.program_id where p.owner_id = $1 order by x.id`, [user]),
  calendar: await rows(`select x.id, x.exercise_id, x.exercise_name_snapshot as name, x.position, x.prescription_snapshot, x.superset_group, x.configuration, (select jsonb_agg(s.planned_reps order by s.set_number) from scheduled_sets s where s.scheduled_workout_exercise_id = x.id) as sets
    from scheduled_workout_exercises x join scheduled_workouts w on w.id = x.scheduled_workout_id join user_programs up on up.id = w.user_program_id where up.user_id = $1 order by x.id`, [user]),
  workouts: await rows(`select x.id, x.exercise_id, x.exercise_name_snapshot as name, x.position, x.note, x.configuration, (select jsonb_agg(to_jsonb(s) order by s.set_number) from performed_sets s where s.workout_session_exercise_id = x.id) as sets
    from workout_session_exercises x join workout_sessions ws on ws.id = x.workout_session_id where ws.user_id = $1 order by x.id`, [user]),
});
// What the rows must look like afterwards: the same, only the link of this exercise became its name.
const byName = (before, exercise, name) => Object.fromEntries(Object.entries(before).map(([place, list]) => [place, list.map((row) => (row.exercise_id === exercise ? { ...row, exercise_id: null, name } : row))]));
{
  const emma = await person();
  const fedor = await person();
  const NAME = 'Упражнение, которым поделились';
  const exercise = await ownExercise(emma, NAME);
  await rows("update exercises set description = 'Описание автора', photo_path = $2, photo_paths = array[$2] where id = $1", [exercise, `${emma}/${exercise}/a.webp`]);
  const shared = await program(emma, exercise, 'Программа для друга');
  await oneOffWorkout(emma, exercise, NAME);
  const share = async (user, id) => { await login(user); return (await rows('select create_program_share($1) as code', [id]))[0].code; };
  const accept = async (user, code) => { await login(user); return (await rows('select accept_program_share($1) as id', [code]))[0].id; };
  const received = await accept(fedor, await share(emma, shared));

  // He finished one workout with a set, a setting and a note, and is in the middle of another.
  await start(fedor, received);
  const [{ id: day }] = await rows('select sw.id from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id where up.user_id = $1', [fedor]);
  await rows('select start_workout($1)', [day]);
  const [{ id: first }] = await rows('select x.id from workout_session_exercises x join workout_sessions s on s.id = x.workout_session_id where s.scheduled_workout_id = $1', [day]);
  await rows("update workout_session_exercises set note = 'Локти ближе', configuration = '{\"grip_type_setting\": \"узкий\"}' where id = $1", [first]);
  await rows('update performed_sets set weight = 42.5, reps = 8, completed = true, completed_at = now() where workout_session_exercise_id = $1', [first]);
  await rows('select complete_workout(id) from workout_sessions where scheduled_workout_id = $1', [day]);
  const running = await oneOffWorkout(fedor, exercise, 'Старое название');
  await admin();
  // Rows of different ages: one without a name of its own, one with an old name.
  await rows('update scheduled_workout_exercises set exercise_name_snapshot = null where exercise_id = $1', [exercise]);
  await rows('insert into user_recent_exercises(user_id, exercise_id) values ($1, $2) on conflict do nothing', [fedor, exercise]);

  // The database has never let him make a machine or saved settings on somebody else's exercise.
  await login(fedor);
  await assert.rejects(rows("insert into equipment_instances(owner_user_id, machine_profile_id, custom_name, exercise_id) values ($1, $2, 'Мой', $3)", [fedor, machineProfile, exercise]), /not done on this kind of machine/);
  await assert.rejects(rows("insert into exercise_configurations(owner_user_id, exercise_id, name) values ($1, $2, 'Моя')", [fedor, exercise]), /not available to this owner/);

  // He passed the program on, and that link is not used yet.
  const passedOn = await share(fedor, received);

  await admin();
  const before = await exerciseRows(fedor);
  for (const [place, list] of Object.entries(before)) assert.ok(list.some((row) => row.exercise_id === exercise), `${place} of the other person names the exercise`);
  const otherData = (await traces(fedor)).filter((place) => !['exercise_access_grants.user_id', 'user_recent_exercises.user_id', 'program_share_receipts.recipient_id'].includes(place));
  await removed(emma, 'the author of an exercise in the program of another person');
  assert.deepEqual(await exerciseRows(fedor), byName(before, exercise, NAME), 'every row stays as it was, the exercise by its name');
  assert.deepEqual(await rows('select 1 from exercises where id = $1', [exercise]), [], 'the card of the author is gone');
  assert.deepEqual(await rows('select 1 from exercise_access_grants where exercise_id = $1 union all select 1 from user_recent_exercises where exercise_id = $1', [exercise]), [], 'nor is there access to it or a place among the recent ones');
  assert.deepEqual(await traces(fedor), otherData, 'nothing else of the other person is gone');

  // The running workout goes on: a set is changed, one is added, the workout is finished.
  await login(fedor);
  const [{ workout_session_exercise_id: card }] = await rows('select workout_session_exercise_id from performed_sets where id = $1', [running.set]);
  await rows('update performed_sets set weight = 45 where id = $1', [running.set]);
  await rows("insert into performed_sets(workout_session_exercise_id, set_number, set_type, weight, reps, completed) values ($1, 2, 'working', 47.5, 6, true)", [card]);
  await rows('select complete_workout($1)', [running.session]);
  assert.equal((await rows('select status from workout_sessions where id = $1', [running.session]))[0].status, 'completed');
  // The program can be started again, and the link he gave away still hands the program over.
  await admin();
  await rows("update user_programs set status = 'completed' where user_id = $1", [fedor]);
  await start(fedor, received);
  await rows('select start_workout(sw.id) from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id where up.user_id = $1 and up.status = $2', [fedor, 'active']);
  const galina = await person();
  await accept(galina, passedOn);
  await admin();
  assert.equal((await exerciseRows(galina)).program[0].name, NAME, 'the program passed on opens with the name');
}

// ---- 6a. A result of the second format on such an exercise is kept as it is, and the guard of
// the history still refuses to change the exercise, for the app and for the server alike.
{
  const irina = await person();
  const klim = await person();
  const exercise = await ownExercise(irina, 'С результатом второго вида');
  const { set } = await oneOffWorkout(klim, exercise, 'С результатом второго вида');
  await db.exec('alter table performed_sets disable trigger user');
  await rows("update performed_sets set weight = null, reps = null, result_v2 = jsonb_build_object('exercise_id', $2::text, 'weight', 40, 'reps', 8) where id = $1", [set, exercise]);
  await db.exec('alter table performed_sets enable trigger user');
  const result = () => rows('select s.result_v2, x.exercise_id, x.exercise_name_snapshot as name from performed_sets s join workout_session_exercises x on x.id = s.workout_session_exercise_id where s.id = $1', [set]);
  const [before] = await result();
  const change = (to) => rows('update workout_session_exercises x set exercise_id = $2 from performed_sets s where s.workout_session_exercise_id = x.id and s.id = $1', [set, to]);
  await assert.rejects(change(baseExercise), /Cannot replace an exercise with saved v2 results/, 'the server cannot put another exercise');
  await login(klim);
  await assert.rejects(change(baseExercise), /Cannot replace an exercise with saved v2 results/, 'the app cannot put another exercise');
  await assert.rejects(change(null), /Cannot replace an exercise with saved v2 results/, 'the app cannot drop the link');
  await removed(irina, 'the author of an exercise with a result of the second format');
  assert.deepEqual(await result(), [{ ...before, exercise_id: null }], 'the result of the other person is the same');
}

// ---- 7. A deletion the server refuses changes nothing. No such person is known any more, so a
// key is made here that refuses.
{
  const emma = await person();
  const fedor = await person();
  const exercise = await ownExercise(emma, 'Упражнение');
  await oneOffWorkout(emma, exercise, 'Упражнение');
  await oneOffWorkout(fedor, exercise, 'Упражнение');
  await db.exec('create table public.holds_a_person(user_id uuid references auth.users(id) on delete restrict)');
  await rows('insert into holds_a_person values ($1)', [emma]);
  const before = [await traces(emma), await exerciseRows(fedor)];
  await assert.rejects(remove(emma), /holds_a_person_user_id_fkey/);
  assert.deepEqual([await traces(emma), await exerciseRows(fedor)], before, 'a refused deletion leaves every row where it was');
  await db.exec('drop table public.holds_a_person');
  await removed(emma, 'the same person, once nothing refuses');
}

// ---- The migration itself: the rule is a trigger of the same transaction, closed to the app.
const migration = readFileSync('supabase/migrations/20261223130000_delete_account_with_standalone_workouts.sql', 'utf8').replace(/\r\n/g, '\n');
assert.match(migration, /foreign key \(standalone_owner_id\) references auth\.users\(id\) on delete cascade/);
assert.match(migration, /before delete on auth\.users\s+for each row execute function private\.remove_user_training_data\(\)/);
assert.match(migration, /revoke all on function private\.remove_user_training_data\(\) from public, anon, authenticated/);
await login((await person()));
await assert.rejects(db.query('select private.remove_user_training_data()'), 'the app cannot call the rule');
await admin();

// The tester's own server deletes an account the way the real function does: the same buckets.
const functionBuckets = readFileSync('supabase/functions/delete-account/index.ts', 'utf8').match(/const USER_STORAGE_BUCKETS = (\[[^\]]*\]);/)[1];
const testerBuckets = readFileSync('tests/smoke/backend.mjs', 'utf8').match(/const buckets = (\[[^\]]*\]);/)[1];
assert.deepEqual(JSON.parse(testerBuckets.replaceAll("'", '"')), JSON.parse(functionBuckets), 'the tester cleans the same buckets as delete-account');

console.log('An account with one-off workouts, own exercises in use, also by other people, and sets on own machines is deleted whole; others keep such an exercise by its name; a refused deletion changes nothing.');
