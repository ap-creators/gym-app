// Issue #168: supersets and the execution settings of an exercise in a program.
//   * The members of a superset share a group and follow each other; the rest after a round and
//     each exercise's planned settings (grip, stance…) are stored with it.
//   * Starting the program, starting a workout and editing the program carry all of it to the
//     planned workouts and to the workout itself; a workout already started keeps what it had.
//   * A catalog program may describe supersets and explicit sets; old payloads adopt as before.
//   * Programs without supersets behave exactly as before.
// Runs the live schema (fixture) and the migrations in a disposable PGlite database.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const schema = JSON.parse(read('./fixtures/catalog-live-schema-20261015.json'));
const migrationsBefore = [
  '20261108113000_adopt_catalog_with_program_repeat_count.sql',
  '20261108140000_start_program_with_selected_weekdays.sql',
  '20261109145203_sync_not_started_workouts_with_program_edits.sql',
  '20261109170000_keep_chosen_training_weekdays.sql',
  '20261127120000_second_workout_same_day.sql',
  '20261129170000_swap_scheduled_workouts.sql',
].map((name) => read(`../supabase/migrations/${name}`));
const migration = read('../supabase/migrations/20261204120000_supersets_and_execution_settings.sql');

const db = new PGlite();
const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => (await q(sql, args))[0]?.value;
const login = async (id) => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]); await db.exec('set role authenticated'); };
const quote = (value) => '"' + value.replaceAll('"', '""') + '"';
const rejects = async (promise, pattern, label) => {
  await assert.rejects(promise, (error) => { assert.match(error.message, pattern, label); return true; }, label);
};

const plain = (name, reps = [10, 10]) => ({ exercise_id: null, exercise_name_snapshot: name, sets: reps.map((value) => ({ reps: value })) });
const member = (name, group, reps, extra = {}) => ({ ...plain(name, reps), superset_group: group, superset_rest_seconds: 90, ...extra });
const grip = { grip_width_setting: 'широкий', grip_type_setting: '  прямой ', bench_angle_setting: '', extra: 7 };
const workoutOf = (exercises, name = 'A') => ({ name, rest_days_after: 1, exercises });
const programOf = (...workouts) => ({ name: 'Суперсеты', week_count: 1, structure_mode: 'cycle', cycle_repeat_count: 2, schedule_mode: 'custom', weeks: [{ workouts }] });
const supersetWorkout = () => workoutOf([
  plain('Разминка', [15]),
  member('Жим гантелей', 'g1', [15, 15, 12], { configuration: grip }),
  member('Планка', 'g1', [60, 60, 60]),
  plain('Тяга', [8, 8]),
]);

// Rows of one level, in order: name, group (as a letter per distinct group), rest, settings, reps.
const rows = async (table, parentColumn, parentId, setsTable, setsKey, repsColumn) => {
  const found = await q(`select e.id, e.exercise_name_snapshot name, e.superset_group::text grp, e.superset_rest_seconds rest, e.configuration cfg,
      coalesce((select json_agg(s.${repsColumn} order by s.set_number) from ${setsTable} s where s.${setsKey} = e.id), '[]') reps
    from ${table} e where e.${parentColumn} = $1 order by e.position`, [parentId]);
  const letters = new Map();
  return found.map((row) => ({
    name: row.name,
    group: row.grp ? (letters.has(row.grp) ? letters.get(row.grp) : letters.set(row.grp, String.fromCharCode(65 + letters.size)).get(row.grp)) : null,
    rest: row.rest, cfg: row.cfg, reps: row.reps,
  }));
};
const templateRows = async (programId, position = 1) => rows('program_workout_exercises', 'workout_id',
  await scalar('select w.id value from program_workouts w join program_weeks pw on pw.id = w.week_id where pw.program_id = $1 and w.position = $2', [programId, position]),
  'program_exercise_sets', 'workout_exercise_id', 'reps');
const plannedRows = (scheduledId) => rows('scheduled_workout_exercises', 'scheduled_workout_id', scheduledId, 'scheduled_sets', 'scheduled_workout_exercise_id', 'planned_reps');
const sessionRows = (sessionId) => rows('workout_session_exercises', 'workout_session_id', sessionId, 'performed_sets', 'workout_session_exercise_id', 'planned_reps');
const plan = (participationId) => q('select id, status from scheduled_workouts where user_program_id = $1 order by sequence_number', [participationId]);
const groupIds = (sql, args) => q(sql, args).then((found) => found.map((row) => row.value));

const expectedSuperset = [
  { name: 'Разминка', group: null, rest: null, cfg: null, reps: [15] },
  { name: 'Жим гантелей', group: 'A', rest: 90, cfg: { grip_width_setting: 'широкий', grip_type_setting: 'прямой' }, reps: [15, 15, 12] },
  { name: 'Планка', group: 'A', rest: 90, cfg: null, reps: [60, 60, 60] },
  { name: 'Тяга', group: null, rest: null, cfg: null, reps: [8, 8] },
];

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
  // The catalog matcher lives with the exercise catalog; here no name resolves to an exercise.
  await db.exec("create function public.resolve_catalog_exercise(p_name text) returns uuid language sql stable as 'select null::uuid'; grant execute on function public.resolve_catalog_exercise(text) to authenticated;");
  for (const sql of migrationsBefore) await db.exec(sql);

  // A program saved before the migration keeps working and has no group or settings afterwards.
  await login(alice);
  const oldProgram = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(programOf(workoutOf([plain('Присед'), plain('Жим')])))]);
  const oldParticipation = await scalar('select start_program($1, current_date) value', [oldProgram]);
  await db.exec('reset role');
  await db.exec(migration);
  await login(alice);
  assert.deepEqual((await templateRows(oldProgram)).map(({ group, rest, cfg }) => [group, rest, cfg]), [[null, null, null], [null, null, null]], 'old rows get no group');
  const oldSession = await scalar('select start_workout($1) value', [(await plan(oldParticipation))[0].id]);
  assert.deepEqual((await sessionRows(oldSession)).map(({ name, group, reps }) => [name, group, reps]), [['Присед', null, [10, 10]], ['Жим', null, [10, 10]]], 'an old program still starts as before');
  await q('select complete_workout($1)', [oldSession]);

  // Saving: the group, the rest and the cleaned settings are stored on the template.
  const programId = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(programOf(supersetWorkout(), workoutOf([plain('Выпады')], 'B')))]);
  assert.deepEqual(await templateRows(programId), expectedSuperset, 'template keeps the superset, its rest and the settings');

  // Wrong groups are refused with a clear reason.
  await rejects(q('select create_program_with_schedule($1::jsonb)', [JSON.stringify(programOf(workoutOf([member('Жим', 'g1', [10]), plain('Тяга'), member('Планка', 'g1', [10])])))]),
    /follow each other/, 'members of a superset must be consecutive');
  await rejects(q('select create_program_with_schedule($1::jsonb)', [JSON.stringify(programOf(workoutOf([member('Жим', 'g1', [10]), plain('Тяга')])))]),
    /at least two exercises/, 'a superset of one exercise is refused');
  await rejects(q('select create_program_with_schedule($1::jsonb)', [JSON.stringify(programOf(workoutOf([member('Жим', 'g1', [10], { superset_rest_seconds: 5000 }), member('Планка', 'g1', [10])])))]),
    /between 0 and 3600/, 'rest is limited to an hour');
  // The same key in two workouts means two different groups.
  const twoWorkouts = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(programOf(supersetWorkout(), supersetWorkout()))]);
  const twoGroups = await groupIds(`select distinct pwe.superset_group::text value from program_workout_exercises pwe join program_workouts w on w.id = pwe.workout_id
    join program_weeks pw on pw.id = w.week_id where pw.program_id = $1 and pwe.superset_group is not null`, [twoWorkouts]);
  assert.equal(twoGroups.length, 2, 'a group belongs to one workout');

  // Starting the program and a workout carries everything to the plan and to the session.
  const participation = await scalar('select start_program($1, current_date) value', [programId]);
  const [first, second, third] = await plan(participation);
  assert.deepEqual(await plannedRows(first.id), expectedSuperset, 'planned workout keeps the superset');
  assert.deepEqual(await plannedRows(third.id), expectedSuperset, 'the second cycle keeps it too');
  const session = await scalar('select start_workout($1) value', [first.id]);
  assert.deepEqual(await sessionRows(session), expectedSuperset, 'the workout keeps the superset and the planned settings');
  const weekdays = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(programOf(supersetWorkout()))]);
  // Start on the next Monday (including today), regardless of the CI runner's weekday.
  const weekdaysParticipation = await scalar('select start_program_with_weekdays($1, current_date + ((8 - extract(isodow from current_date)::int) % 7), array[1,3,5]) value', [weekdays]);
  assert.deepEqual(await plannedRows((await plan(weekdaysParticipation))[0].id), expectedSuperset, 'start on chosen weekdays keeps it');

  // Editing: reorder the members, drop the settings, add a third member, change the rest.
  const edited = programOf(workoutOf([
    plain('Разминка', [15]),
    member('Планка', 'x', [45, 45], { superset_rest_seconds: 60 }),
    member('Жим гантелей', 'x', [12, 12], { superset_rest_seconds: 60 }),
    member('Скручивания', 'x', [20, 20], { superset_rest_seconds: 60, configuration: { stance_width_setting: 'узкая' } }),
  ]), workoutOf([plain('Выпады')], 'B'));
  await q('select update_program_with_schedule($1, $2::jsonb)', [programId, JSON.stringify(edited)]);
  const expectedEdited = [
    { name: 'Разминка', group: null, rest: null, cfg: null, reps: [15] },
    { name: 'Планка', group: 'A', rest: 60, cfg: null, reps: [45, 45] },
    { name: 'Жим гантелей', group: 'A', rest: 60, cfg: null, reps: [12, 12] },
    { name: 'Скручивания', group: 'A', rest: 60, cfg: { stance_width_setting: 'узкая' }, reps: [20, 20] },
  ];
  assert.deepEqual(await templateRows(programId), expectedEdited, 'the edit is saved');
  assert.deepEqual(await plannedRows(third.id), expectedEdited, 'a not-started workout follows the edit');
  assert.deepEqual(await sessionRows(session), expectedSuperset, 'the started workout keeps what it had');
  assert.equal((await plan(participation))[1].id, second.id, 'the plan itself is not rebuilt');

  // Removing a member down to one exercise is the client's job: it sends an ordinary exercise.
  await q('select update_program_with_schedule($1, $2::jsonb)', [programId, JSON.stringify(programOf(workoutOf([plain('Разминка', [15]), plain('Планка', [45])]), workoutOf([plain('Выпады')], 'B')))]);
  assert.deepEqual((await plannedRows(third.id)).map(({ group, rest }) => [group, rest]), [[null, null], [null, null]], 'ungrouping reaches the plan');

  // A planned row inserted by hand cannot read another user's template through the copy trigger.
  await login(bob);
  const bobProgram = await scalar('select create_program_with_schedule($1::jsonb) value', [JSON.stringify(programOf(workoutOf([plain('Bob')])))]);
  const bobParticipation = await scalar('select start_program($1, current_date) value', [bobProgram]);
  const bobWorkout = (await plan(bobParticipation))[0].id;
  await db.exec('reset role');
  const aliceMember = await scalar('select id value from program_workout_exercises where superset_group is not null limit 1');
  await login(bob);
  await q('insert into scheduled_workout_exercises(scheduled_workout_id, source_program_workout_exercise_id, exercise_name_snapshot, position) values($1, $2, $3, 9)', [bobWorkout, aliceMember, 'Чужое']);
  assert.deepEqual(await scalar("select json_build_array(superset_group, configuration) value from scheduled_workout_exercises where exercise_name_snapshot = 'Чужое'"), [null, null], 'RLS hides another user\'s template from the trigger');

  // The catalog: a payload with supersets, explicit sets and settings; an old payload as before.
  await db.exec('reset role');
  const catalogPayload = { cycle: { workouts: [{ name: 'Тренировка 1', exercises: [
    { name: 'Гиперэкстензия', prescription: '3 круга по 15', superset_group: 'SS00001', superset_rest_seconds: 120, sets: [{ reps: 15 }, { reps: 15 }, { reps: 15 }], configuration: { grip_type_setting: 'прямой' } },
    { name: 'Подъёмы ног в висе', prescription: '3 круга по 25', superset_group: 'SS00001', superset_rest_seconds: 120, sets: [{ reps: 25 }, { reps: 25 }, { reps: 25 }] },
    { name: 'Присед', prescription: '4*15' },
  ] }] } };
  await q("insert into catalog_programs(id, name, source_key, source_payload, published) values ('50000000-0000-4000-8000-000000000001', 'Каталог', 'c1', $1::jsonb, true)", [JSON.stringify(catalogPayload)]);
  await login(alice);
  const adopted = await scalar("select adopt_catalog_program('50000000-0000-4000-8000-000000000001') value");
  assert.deepEqual(await templateRows(adopted), [
    { name: 'Гиперэкстензия', group: 'A', rest: 120, cfg: { grip_type_setting: 'прямой' }, reps: [15, 15, 15] },
    { name: 'Подъёмы ног в висе', group: 'A', rest: 120, cfg: null, reps: [25, 25, 25] },
    { name: 'Присед', group: null, rest: null, cfg: null, reps: [15, 15, 15, 15] },
  ], 'a catalog superset is adopted with its sets; a plain row still parses its prescription');

  // Issue #173: the settings chosen during a workout are written to its own exercise row by its owner
  // (updateExerciseConfiguration in the app). Another user cannot change them, and only an object fits.
  const chosenRow = await scalar('select id value from workout_session_exercises where workout_session_id = $1 order by position limit 1', [session]);
  const chosenSettings = { grip_width_setting: 'узкий', grip_type_setting: 'обратный', bench_angle_setting: null };
  await q('update workout_session_exercises set configuration = $1::jsonb where id = $2', [JSON.stringify(chosenSettings), chosenRow]);
  assert.deepEqual(await scalar('select configuration value from workout_session_exercises where id = $1', [chosenRow]), chosenSettings, 'the owner writes the settings of a started workout');
  await assert.rejects(q("update workout_session_exercises set configuration = '[]'::jsonb where id = $1", [chosenRow]), /configuration_check/, 'only an object of settings');
  await login(bob);
  await q("update workout_session_exercises set configuration = '{\"grip_width_setting\":\"широкий\"}'::jsonb where id = $1", [chosenRow]);
  await login(alice);
  assert.deepEqual(await scalar('select configuration value from workout_session_exercises where id = $1', [chosenRow]), chosenSettings, 'another user changes nothing');
  await q('update workout_session_exercises set configuration = null where id = $1', [chosenRow]);
  assert.equal(await scalar('select configuration value from workout_session_exercises where id = $1', [chosenRow]), null, 'and clears them');

  console.log('Supersets passed: saved with rest and settings, validated, carried to the plan and the workout, follow program edits, keep started workouts, adopted from the catalog, old programs unchanged.');
} finally { await db.close(); }
