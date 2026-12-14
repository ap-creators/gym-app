// Issue #183: a machine belongs to the exercise it was created in. This runs the migration on a
// disposable PostgreSQL (PGlite, no network): machines made before it go to the exercise their
// characteristics were written for, or without characteristics to the exercise of their first set;
// a new machine must name its exercise, the exercise is never rewritten, and sets
// recorded on a machine of another exercise stay as they are and can still be corrected.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const db = new PGlite();
const uuid = (group, n) => `${group}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const alice = uuid(1, 1), bob = uuid(1, 2);
const STACK = uuid(2, 1), LEVER = uuid(2, 2);
const EXTENSION = uuid(3, 1), ABDUCTION = uuid(3, 2), PULLDOWN = uuid(3, 3), BENCH = uuid(3, 4), PRIVATE = uuid(3, 5);
const schedule = uuid(4, 1), session = uuid(4, 2);
const onExtension = uuid(5, 1), onAbduction = uuid(5, 2);
// Machines made before the migration.
const HAMMER = uuid(6, 1), SETS_ONLY = uuid(6, 2), UNUSED = uuid(6, 3), SAME_MOMENT = uuid(6, 4), UNLINKED = uuid(6, 5), ARCHIVED = uuid(6, 6);
const rows = async (sql, values) => (await db.query(sql, values)).rows;
const refused = async (sql, code, values) => assert.rejects(db.query(sql, values), (error) => error.code === code, sql);
const as = (user) => db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${user}',false)`);
const homes = async () => Object.fromEntries((await rows('select id, exercise_id from equipment_instances')).map((row) => [row.id, row.exercise_id]));

let setNumber = 0;
// A set recorded on a machine, done at `at`.
async function recordSet(sessionExercise, exercise, machine, at) {
  setNumber += 1;
  const result = { metric_version: 'v2', exercise_id: exercise, measurement_type: 'weight_reps', load_mode: 'stack', weight_unit: 'kg', configuration_key: 'standard', laterality: 'bilateral', set_type: 'working', completed: true, weight: 40, reps: 10, equipment_instance_id: machine };
  const [row] = await rows(`insert into performed_sets(workout_session_exercise_id,set_number,completed,completed_at,updated_at,result_v2)
    values($1,$2,true,$3,$3,$4) returning id`, [sessionExercise, setNumber, at, result]);
  return { id: row.id, result };
}

try {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated,anon;
    insert into auth.users values('${alice}'),('${bob}');
    create table scheduled_workouts(id uuid primary key); create table scheduled_workout_exercises(id uuid primary key); create table scheduled_sets(id uuid primary key);
    insert into scheduled_workouts values('${schedule}');`);
  await db.exec(read('../supabase/schema/exercises.sql'));
  for (const name of ['20261015084238_exercise_catalog_v2_foundation.sql', '20261015090011_exercise_machine_profiles.sql']) await db.exec(read(`../supabase/migrations/${name}`));
  await db.exec(read('../supabase/schema/workout-session.sql').split('create or replace function public.start_workout')[0]);
  for (const name of ['20261015100010_exercise_result_snapshots_v2.sql', '20261129160000_machine_characteristics.sql']) await db.exec(read(`../supabase/migrations/${name}`));

  // The catalog: two leg exercises loaded the same way, a pulldown that lost its machine type, a bench press without any.
  await db.exec(`insert into machine_profiles(id,code,name_ru,machine_category,loading_mechanism) values
      ('${STACK}','test_stack','Блочный со стеком','selectorized','stack'),
      ('${LEVER}','test_lever','Рычажный с дисками','plate_loaded_lever','plates');
    insert into exercises(id,name,muscle_group,exercise_type,movement_type,measurement_type,load_mode,laterality) values
      ('${EXTENSION}','Разгибание ног сидя в тренажёре','Ноги','Силовое','Разгибание','weight_reps','stack','bilateral'),
      ('${ABDUCTION}','Отведение ног сидя в тренажёре','Ягодицы','Силовое','Отведение','weight_reps','stack','bilateral'),
      ('${PULLDOWN}','Тяга верхнего блока к груди','Спина','Силовое','Тяга','weight_reps','stack','bilateral'),
      ('${BENCH}','Жим лёжа','Грудь','Силовое','Жим','weight_reps','barbell_total','bilateral');
    insert into exercises(id,name,muscle_group,exercise_type,movement_type,owner_id) values ('${PRIVATE}','Личное упражнение','Ноги','Пользовательское','Пользовательское','${alice}');
    insert into exercise_machine_profiles values ('${EXTENSION}','${STACK}'),('${EXTENSION}','${LEVER}'),('${ABDUCTION}','${STACK}'),('${PULLDOWN}','${STACK}'),('${PRIVATE}','${STACK}');
    insert into workout_sessions(id,user_id,scheduled_workout_id) values('${session}','${alice}','${schedule}');
    insert into workout_session_exercises(id,workout_session_id,exercise_id,position) values ('${onExtension}','${session}','${EXTENSION}',1),('${onAbduction}','${session}','${ABDUCTION}',2);
    insert into equipment_instances(id,owner_user_id,machine_profile_id,custom_name,archived_at) values
      ('${HAMMER}','${alice}','${STACK}','Hammer Меркурий',null),
      ('${SETS_ONLY}','${alice}','${STACK}','Только подходы',null),
      ('${UNUSED}','${alice}','${STACK}','Ни разу не использован',null),
      ('${SAME_MOMENT}','${alice}','${STACK}','В один момент',null),
      ('${UNLINKED}','${alice}','${STACK}','Упражнение без этого типа',null),
      ('${ARCHIVED}','${alice}','${STACK}','Удалённый',now());`);

  // The case of the issue. «Hammer Меркурий» got its characteristics in the extension, but its first
  // set was recorded earlier in the abduction, where the old shared list showed it. The characteristics
  // decide, and of two exercises with characteristics the earlier one.
  const foreignSet = await recordSet(onAbduction, ABDUCTION, HAMMER, '2026-12-01 10:00+00');
  await db.query(`insert into exercise_configurations(owner_user_id,exercise_id,equipment_instance_id,name,seat_setting,created_at) values($1,$2,$3,'Hammer Меркурий','4','2026-12-06 10:00+00')`, [alice, EXTENSION, HAMMER]);
  await db.query(`insert into exercise_configurations(owner_user_id,exercise_id,equipment_instance_id,name,seat_setting,created_at) values($1,$2,$3,'Hammer Меркурий','7','2026-12-07 10:00+00')`, [alice, ABDUCTION, HAMMER]);
  await recordSet(onExtension, EXTENSION, HAMMER, '2026-12-06 10:10+00');
  // No characteristics: the exercise of the earliest set, whatever the order the rows were written in.
  await recordSet(onExtension, EXTENSION, SETS_ONLY, '2026-12-09 10:00+00');
  await recordSet(onAbduction, ABDUCTION, SETS_ONLY, '2026-12-02 10:00+00');
  // Done at the same moment in one workout: the exercise that stands higher.
  await recordSet(onAbduction, ABDUCTION, SAME_MOMENT, '2026-12-03 10:00+00');
  await recordSet(onExtension, EXTENSION, SAME_MOMENT, '2026-12-03 10:00+00');
  // Characteristics written for an exercise that is no longer done on this kind of machine (the catalog
  // now ties the pulldown to another kind) do not count: the exercise of the first set takes it.
  await db.query(`insert into exercise_configurations(owner_user_id,exercise_id,equipment_instance_id,name,created_at) values($1,$2,$3,'Упражнение без этого типа','2026-11-01 10:00+00')`, [alice, PULLDOWN, UNLINKED]);
  await db.exec(`update exercise_machine_profiles set machine_profile_id='${LEVER}' where exercise_id='${PULLDOWN}'`);
  await recordSet(onAbduction, ABDUCTION, UNLINKED, '2026-12-04 10:00+00');
  await recordSet(onExtension, EXTENSION, ARCHIVED, '2026-12-04 11:00+00');

  const setsBefore = await rows('select * from performed_sets order by id');
  const configurationsBefore = await rows('select id, exercise_id, equipment_instance_id, seat_setting from exercise_configurations order by id');
  const migration = read('../supabase/migrations/20261214120000_machine_per_exercise.sql');
  await db.exec(migration);
  const expected = { [HAMMER]: EXTENSION, [SETS_ONLY]: ABDUCTION, [UNUSED]: null, [SAME_MOMENT]: EXTENSION, [UNLINKED]: ABDUCTION, [ARCHIVED]: EXTENSION };
  assert.deepEqual(await homes(), expected);
  // Nothing recorded is rewritten: the sets, the characteristics and the archive mark are as they were.
  assert.deepEqual(await rows('select * from performed_sets order by id'), setsBefore);
  assert.deepEqual(await rows('select id, exercise_id, equipment_instance_id, seat_setting from exercise_configurations order by id'), configurationsBefore);
  assert.deepEqual((await rows('select id from equipment_instances where archived_at is not null')).map((row) => row.id), [ARCHIVED]);
  // Repeatable, and a machine that has its exercise is left alone even when an earlier use turns up
  // (an app that has not been updated yet can still record such a set).
  await recordSet(onExtension, EXTENSION, SETS_ONLY, '2026-10-01 10:00+00');
  await db.exec(migration);
  assert.deepEqual(await homes(), expected);

  await as(alice);
  // A new machine names its exercise, and the exercise is done on this kind of machine.
  await refused(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name) values($1,$2,'Без упражнения')`, '23514', [alice, STACK]);
  await refused(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name,exercise_id) values($1,$2,'Не тот тип',$3)`, '23514', [alice, STACK, BENCH]);
  await refused(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name,exercise_id) values($1,$2,'Не тот тип',$3)`, '23514', [alice, LEVER, ABDUCTION]);
  const [created] = await rows(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name,exercise_id) values($1,$2,'Для отведений',$3) returning id, exercise_id`, [alice, STACK, ABDUCTION]);
  assert.equal(created.exercise_id, ABDUCTION);
  // The same name in another exercise is another machine: nothing is shared between exercises.
  const [twin] = await rows(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name,exercise_id) values($1,$2,'Для отведений',$3) returning id`, [alice, STACK, EXTENSION]);
  assert.notEqual(twin.id, created.id);
  // It keeps its exercise for good; its name still changes, and it can still be archived.
  await refused('update equipment_instances set exercise_id=$2 where id=$1', '23514', [created.id, EXTENSION]);
  await refused('update equipment_instances set exercise_id=null where id=$1', '23514', [created.id]);
  await refused('update equipment_instances set exercise_id=$2 where id=$1', '23514', [HAMMER, ABDUCTION]);
  await db.query(`update equipment_instances set custom_name='Hammer у окна' where id=$1`, [HAMMER]);
  await db.query('update equipment_instances set archived_at=now() where id=$1', [twin.id]);
  assert.equal((await homes())[HAMMER], EXTENSION);
  // A machine left without an exercise may be given one once, of its own kind only.
  await refused('update equipment_instances set exercise_id=$2 where id=$1', '23514', [UNUSED, BENCH]);
  await db.query(`update equipment_instances set custom_name='Переименован без упражнения' where id=$1`, [UNUSED]);
  await db.query('update equipment_instances set exercise_id=$2 where id=$1', [UNUSED, ABDUCTION]);
  await refused('update equipment_instances set exercise_id=$2 where id=$1', '23514', [UNUSED, EXTENSION]);

  // Characteristics are written for the machine's own exercise only.
  await db.query(`insert into exercise_configurations(owner_user_id,exercise_id,equipment_instance_id,name,seat_setting) values($1,$2,$3,'Для отведений','3')`, [alice, ABDUCTION, created.id]);
  await refused(`insert into exercise_configurations(owner_user_id,exercise_id,equipment_instance_id,name,seat_setting) values($1,$2,$3,'Для отведений','3')`, '23514', [alice, EXTENSION, created.id]);
  await db.query(`update exercise_configurations set seat_setting='5' where equipment_instance_id=$1 and exercise_id=$2`, [HAMMER, EXTENSION]);
  await refused(`update exercise_configurations set seat_setting='8' where equipment_instance_id=$1 and exercise_id=$2`, '23514', [HAMMER, ABDUCTION]);
  // Settings saved without a machine are as free as before.
  await db.query(`insert into exercise_configurations(owner_user_id,exercise_id,name) values($1,$2,'Без тренажёра')`, [alice, BENCH]);

  // A set recorded in the abduction on the extension's machine before the change stays in the history
  // and can still be corrected: its weight changes, its machine does not.
  await db.query('update performed_sets set result_v2=$2 where id=$1', [foreignSet.id, { ...foreignSet.result, weight: 42.5 }]);
  assert.equal((await rows('select result_v2 from performed_sets where id=$1', [foreignSet.id]))[0].result_v2.equipment_instance_id, HAMMER);
  await refused('update performed_sets set result_v2=$2 where id=$1', '23514', [foreignSet.id, { ...foreignSet.result, equipment_instance_id: created.id }]);
  // A new set is recorded on the exercise's own machine.
  const own = await recordSet(onAbduction, ABDUCTION, created.id, '2026-12-14 10:00+00');
  assert.equal((await rows('select result_equipment_instance_id from performed_sets where id=$1', [own.id]))[0].result_equipment_instance_id, created.id);

  // Another user neither sees these machines nor makes one in an exercise that is not theirs.
  await as(bob);
  assert.equal((await rows('select count(*)::int n from equipment_instances'))[0].n, 0);
  await refused(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name,exercise_id) values($1,$2,'Чужое упражнение',$3)`, '23514', [bob, STACK, PRIVATE]);
  await refused(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name,exercise_id) values($1,$2,'За другого',$3)`, '42501', [alice, STACK, ABDUCTION]);
  const [bobs] = await rows(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name,exercise_id) values($1,$2,'Свой',$3) returning id`, [bob, STACK, ABDUCTION]);
  await as(alice);
  assert.equal((await rows('select count(*)::int n from equipment_instances where id=$1', [bobs.id]))[0].n, 0);
  const [mine] = await rows(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name,exercise_id) values($1,$2,'Для личного',$3) returning exercise_id`, [alice, STACK, PRIVATE]);
  assert.equal(mine.exercise_id, PRIVATE);
  await db.exec('reset role; set role anon');
  await assert.rejects(db.exec('select * from equipment_instances'), (error) => error.code === '42501');
  await db.exec('reset role');

  console.log('Machine per exercise SQL: old machines go to the exercise of their characteristics or first set, a new one names its exercise and keeps it, characteristics follow, recorded sets untouched, repeatable migration, two-owner RLS passed.');
} finally { await db.close(); }
