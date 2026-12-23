// Issue #313: «Не удалось удалить аккаунт» for a person who had ever started «Разовая тренировка».
// The server refused to delete the user because rows of the person still pointed at something
// that was being deleted. This check builds the tester's copy of the database (every migration
// of the repository) and deletes people with the histories that used to be refused:
//   - a one-off workout;
//   - an own exercise in a workout and in an own program;
//   - a set recorded on an own machine.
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

// ---- 6. A deletion the server refuses changes nothing. Today that is the owner of an own
// exercise that stands in a program another person accepted: the rows of that other person
// point at the exercise, and what becomes of them is not decided yet.
{
  const emma = await person();
  const fedor = await person();
  const exercise = await ownExercise(emma, 'Упражнение, которым поделились');
  const shared = await program(emma, exercise, 'Программа для друга');
  await oneOffWorkout(emma, exercise, 'Упражнение, которым поделились');
  await login(emma);
  const [{ code }] = await rows('select create_program_share($1) as code', [shared]);
  await login(fedor);
  await rows('select accept_program_share($1)', [code]);
  const before = await traces(emma);
  await admin();
  await assert.rejects(db.query('delete from auth.users where id = $1', [emma]), /program_workout_exercises_exercise_id_fkey/);
  assert.deepEqual(await traces(emma), before, 'a refused deletion leaves every row of the person where it was');
  assert.equal((await rows('select count(*)::int as n from workout_sessions where user_id = $1', [emma]))[0].n, 1, 'the workout of the person is still there');
  // The other person leaves first: nothing holds the owner any more.
  await removed(fedor, 'the person who accepted the program');
  await removed(emma, 'the owner, once nobody else uses the exercise');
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

console.log('An account with one-off workouts, own exercises in use and sets on own machines is deleted whole; a refused deletion changes nothing.');
