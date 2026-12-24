// Issue #206: the migration that turns every set into two numbers, `weight` and `reps`, on sets shaped like
// the recorded ones. It runs on the tester's copy of the server, built up to the migration.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { configurationKey, parseConfigurationKey } from '../src/lib/exerciseConfiguration.js';
import { rememberedExecution } from '../src/lib/executionMemory.js';
import { buildDatabase } from './smoke/database.mjs';

const FILE = '20261224140000_one_set_format.sql';
const migration = readFileSync(new URL(`../supabase/migrations/${FILE}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { db, problems } = await buildDatabase({ before: FILE });
assert.deepEqual(problems, []);
const rows = async (sql, params) => (await db.query(sql, params)).rows;
const refused = (sql, params) => assert.rejects(db.query(sql, params), (error) => error.code === '23514');

// ---- One finished workout and one still open, with a card of every kind of the old base.
const user = randomUUID();
await db.query("insert into auth.users(id, email) values ($1, 'sets@copy.test')", [user]);
const workoutOf = async (status, lastActivity) => {
  const scheduled = randomUUID();
  const session = randomUUID();
  await db.query("insert into scheduled_workouts(id, standalone_owner_id, workout_name, scheduled_date, status, sequence_number, week_number) values ($1, $2, 'A', '2026-12-01', $3, 1, 1)", [scheduled, user, status === 'completed' ? 'completed' : 'scheduled']);
  await db.query('insert into workout_sessions(id, user_id, scheduled_workout_id, status, ended_at, last_activity_at) values ($1, $2, $3, $4, $5, $6)', [session, user, scheduled, status, status === 'completed' ? '2026-12-01T10:00:00Z' : null, lastActivity]);
  return session;
};
const done = await workoutOf('completed', '2026-12-01T10:00:00Z');
const open = await workoutOf('active', '2026-12-02T10:00:00Z');
const [profile] = await rows('select id from machine_profiles order by code limit 1');
let position = 0;
const card = async (session, type, load, { machine = false, configuration = null, plan = null } = {}) => {
  const exercise = randomUUID();
  const id = randomUUID();
  await db.query(`insert into exercises(id, name, muscle_group, exercise_type, movement_type, measurement_type, load_mode, laterality)
    values ($1, $2, 'Ноги', 'Силовое', 'Движение', $3, $4, 'bilateral')`, [exercise, `Карточка ${exercise}`, type, load]);
  let instance = null;
  if (machine) {
    instance = randomUUID();
    await db.query('insert into exercise_machine_profiles(exercise_id, machine_profile_id) values ($1, $2)', [exercise, profile.id]);
    await db.query("insert into equipment_instances(id, owner_user_id, machine_profile_id, exercise_id, custom_name) values ($1, $2, $3, $4, 'Синий')", [instance, user, profile.id, exercise]);
  }
  let source = null;
  if (plan) {
    source = randomUUID();
    await db.query("insert into scheduled_workout_exercises(id, scheduled_workout_id, exercise_id, exercise_name_snapshot, position, configuration) select $1, scheduled_workout_id, $2, 'Карточка', $3, $4 from workout_sessions where id = $5", [source, exercise, position + 1, plan, session]);
  }
  await db.query('insert into workout_session_exercises(id, workout_session_id, exercise_id, position, source_scheduled_workout_exercise_id) values ($1, $2, $3, $4, $5)', [id, session, exercise, ++position, source]);
  await db.query('update workout_session_exercises set configuration = $2 where id = $1', [id, configuration ?? plan]);
  return { id, exercise, instance, type, load, count: 0 };
};
const snapshot = (of, metrics, { completed = true, set_type = 'working', key = 'standard' } = {}) => ({
  metric_version: 'v2', exercise_id: of.exercise, measurement_type: of.type, load_mode: of.load, weight_unit: 'kg', laterality: 'bilateral',
  configuration_key: key, equipment_instance_id: of.instance, set_type, completed, ...metrics,
});
const record = async (of, metrics, options = {}) => {
  const result = snapshot(of, metrics, options);
  const [{ id }] = await rows('insert into performed_sets(workout_session_exercise_id, set_number, set_type, completed, completed_at, result_v2) values ($1, $2, $3, $4, $5, $6) returning id', [of.id, ++of.count, result.set_type, result.completed, result.completed ? '2026-12-01T09:30:00Z' : null, result]);
  return id;
};

const settings = { ...parseConfigurationKey('standard'), seat_setting: '4', grip_width_setting: 'широкий', 'variation:Количество рук': 'Две' };
const press = await card(done, 'weight_reps', 'stack', { machine: true });
const dumbbells = await card(done, 'weight_reps', 'dumbbell_each');
const pullUps = await card(done, 'bodyweight_reps', 'bodyweight', { plan: { grip_width_setting: 'узкий' } });
const gravitron = await card(done, 'assisted_reps', 'assistance', { machine: true, configuration: { equipment_instance_id: null, grip_type_setting: 'обратный' } });
const plank = await card(done, 'duration', 'bodyweight');
const carry = await card(done, 'carry', 'dumbbell_each');
const run = await card(done, 'cardio', 'none');
const current = await card(open, 'weight_reps', 'barbell_total');

const expected = new Map([
  [await record(press, { weight: 42.5, reps: 10 }, { key: configurationKey(settings) }), ['42.50', 10]],
  [await record(press, { weight: 20, reps: 12 }, { set_type: 'warmup' }), ['20.00', 12]],
  [await record(dumbbells, { weight: 14, reps: 8 }), ['14.00', 8]],
  [await record(dumbbells, { weight: 16 }, { completed: false }), ['16.00', null]],
  [await record(pullUps, { reps: 9 }, { key: configurationKey({ grip_width_setting: 'широкий' }) }), [null, 9]],
  [await record(pullUps, { weight: 5, reps: 6 }), ['5.00', 6]],
  [await record(gravitron, { assistance_weight: 25, reps: 8 }, { key: configurationKey({ grip_type_setting: 'прямой' }) }), ['25.00', 8]],
  [await record(plank, { duration_seconds: 45 }), [null, 45]],
  [await record(plank, { weight: 10, duration_seconds: 60 }), ['10.00', 60]],
  [await record(carry, { weight: 24, reps: 20 }), ['24.00', 20]],
  // What the two columns cannot say is left to the archive.
  [await record(plank, { duration_seconds: 1200 }), [null, null]],
  [await record(plank, { weight: 10, duration_seconds: 30.5 }), [null, null]],
  [await record(carry, { weight: 24, distance_meters: 30 }), [null, null]],
  [await record(run, { duration_seconds: 90, distance_meters: 400 }), [null, null]],
  [await record(current, { weight: 60, reps: 5 }), ['60.00', 5]],
]);
// A machine and a grip are often chosen after the first set: the card takes them from the last set that names one.
const late = await card(done, 'weight_reps', 'stack', { machine: true });
const beforeTheChoice = { ...late, instance: null };
expected.set(await record(beforeTheChoice, { weight: 30, reps: 10 }), ['30.00', 10]);
late.count = beforeTheChoice.count;
expected.set(await record(late, { weight: 35, reps: 8 }, { key: configurationKey({ grip_width_setting: 'узкий' }) }), ['35.00', 8]);
const oldWay = randomUUID();
await db.query("insert into performed_sets(id, workout_session_exercise_id, set_number, weight, reps, completed, completed_at) values ($1, $2, 9, 30, 11, true, '2026-12-01T09:30:00Z')", [oldWay, dumbbells.id]);

const all = () => rows('select * from performed_sets order by id');
const cards = () => rows('select id, configuration from workout_session_exercises order by id');
const before = new Map((await all()).map((row) => [row.id, row]));
const activity = () => rows('select id, last_activity_at from workout_sessions order by id');
const activityBefore = await activity();

// ---- The sets.
await db.exec(migration);
for (const row of await all()) {
  const { weight, reps, ...rest } = row;
  const { weight: _weight, reps: _reps, ...was } = before.get(row.id);
  assert.deepEqual(rest, was, 'nothing but the two columns changes: the archive, the mark, the time and the machine stay');
  if (row.id === oldWay) assert.deepEqual([weight, reps], ['30.00', 11]);
  else assert.deepEqual([weight, reps], expected.get(row.id), JSON.stringify(row.result_v2));
}
assert.deepEqual(await activity(), activityBefore, 'an open workout does not look touched by its owner');

// ---- The machine and «как выполняю».
const configurationOf = async (of) => (await rows('select configuration from workout_session_exercises where id = $1', [of.id]))[0].configuration;
const own = (values) => ({ ...Object.fromEntries(Object.entries(parseConfigurationKey('standard')).slice(5)), ...values });
assert.deepEqual(await configurationOf(press), { ...own({ grip_width_setting: 'широкий', 'variation:Количество рук': 'Две' }), equipment_instance_id: press.instance }, 'the seat belongs to the machine and is not copied');
assert.equal(await configurationOf(dumbbells), null, 'nothing was chosen');
assert.deepEqual(await configurationOf(pullUps), own({ grip_width_setting: 'широкий' }), 'what was done replaces the copy of the plan');
assert.deepEqual(await configurationOf(gravitron), { equipment_instance_id: null, grip_type_setting: 'обратный' }, 'a card that says its own keeps it');
assert.deepEqual(await configurationOf(late), { ...own({ grip_width_setting: 'узкий' }), equipment_instance_id: late.instance }, 'a machine and a grip chosen after the first set are carried');
const remembered = rememberedExecution([{ configuration: await configurationOf(press), plan: null, sameProgram: true, sameWorkout: true }], { standalone: false });
assert.equal(remembered.equipmentInstanceId, press.instance, 'the next workout opens on the same machine');
assert.equal(remembered.settings.values.grip_width_setting, 'широкий');

// ---- A second run changes nothing.
const once = { sets: await all(), cards: await cards(), def: await rows("select pg_get_functiondef('public.validate_result_snapshot_v2()'::regprocedure) as def, (select pg_get_triggerdef(oid) from pg_trigger where tgname = 'validate_result_snapshot_v2') as trigger") };
await db.exec(migration);
assert.deepEqual({ sets: await all(), cards: await cards(), def: await rows("select pg_get_functiondef('public.validate_result_snapshot_v2()'::regprocedure) as def, (select pg_get_triggerdef(oid) from pg_trigger where tgname = 'validate_result_snapshot_v2') as trigger") }, once);
assert.match(once.def[0].trigger, /BEFORE INSERT OR UPDATE OF result_v2, workout_session_exercise_id ON/);
const [{ tgenabled }] = await rows("select tgenabled from pg_trigger where tgname = 'gym_workout_activity_sets'");
assert.equal(tgenabled, 'O', 'the activity trigger works again');

// ---- Both clients, as the owner of the sets.
await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false)`);
const set = async (id) => (await rows('select weight, reps, completed, result_v2 from performed_sets where id = $1', [id]))[0];
const numbers = async (id) => { const row = await set(id); return [row.weight, row.reps, row.completed]; };
// The request of a client that is not updated yet: the result in `result_v2`, the columns emptied.
const stale = (id, result) => db.query('update performed_sets set result_v2 = $2, weight = null, reps = null, set_type = $3, completed = $4 where id = $1', [id, result, result.set_type, result.completed]);

const [{ id: fresh }] = await rows('insert into performed_sets(workout_session_exercise_id, set_number) values ($1, 5) returning id', [current.id]);
const typed = snapshot(current, { weight: 62.5, reps: 5 });
await stale(fresh, typed);
assert.deepEqual(await numbers(fresh), ['62.50', 5, true], 'a set of an old client reaches the columns');
await stale(fresh, typed);
assert.deepEqual(await numbers(fresh), ['62.50', 5, true], 'the same request repeated after a lost answer does not empty them');
await stale(fresh, { ...typed, reps: 6, completed: false });
assert.deepEqual(await numbers(fresh), ['62.50', 6, false]);

const archive = (await set(fresh)).result_v2;
await db.query('update performed_sets set weight = 65, reps = 4, completed = true where id = $1', [fresh]);
assert.deepEqual(await set(fresh), { weight: '65.00', reps: 4, completed: true, result_v2: archive }, 'the new client writes the columns, the archive stays');
await db.query('update performed_sets set weight = null, reps = null, completed = false where id = $1', [fresh]);
assert.deepEqual(await numbers(fresh), [null, null, false], 'a cleared set stays cleared');

// Every other check of an old client's request is as it was.
await refused('update performed_sets set result_v2 = null where id = $1', [fresh]);
for (const bad of [{ load_mode: 'stack' }, { configuration_key: 'changed' }, { weight: -1 }, { reps: 0 }, { side: 'left' }, { exercise_id: press.exercise }]) {
  await assert.rejects(stale(fresh, { ...typed, ...bad }), (error) => error.code === '23514', JSON.stringify(bad));
}
const [{ id: byColumns }] = await rows('insert into performed_sets(workout_session_exercise_id, set_number, weight, reps, completed) values ($1, 6, 50, 5, true) returning id', [current.id]);
await assert.rejects(stale(byColumns, typed), (error) => error.code === '23514', 'a set recorded by the new client is not rewritten by an old one');
await db.exec('reset role');
await assert.rejects(db.exec("begin; create or replace function public.validate_result_snapshot_v2() returns trigger language plpgsql as 'begin return new; end'; " + migration.replace(/^begin;$/m, '')), /differs from the expected one/, 'another version of the check is not patched blindly');
await db.exec('rollback');
await db.close();
console.log('One set format: the recorded sets are carried into the two columns, both clients can write.');
