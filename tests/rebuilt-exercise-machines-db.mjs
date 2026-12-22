// Issue #233: «Тренажёр» vanished from the exercise card, because the base rebuilt from the sheets was
// never linked to the kinds of machines. The migration runs on a disposable PostgreSQL (PGlite, no
// network): every machine exercise of the sheets gets its kinds of machines, the others get none, and
// a user can then create a machine in it. The same list in src/ gives the machine's characteristics.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { rebuiltExerciseMachines } from '../src/lib/rebuiltExerciseMachines.js';
import { machineProfiles } from '../data/exercise-catalog/machine-profiles.mjs';
import { machineCharacteristics } from '../src/lib/exerciseConfiguration.js';
import { AXES_NOT_ASKED, settingFieldsFor } from '../src/lib/executionSettingFields.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const sheets = ['legs', 'back', 'chest', 'shoulders', 'arms'].flatMap((name) =>
  Object.values(JSON.parse(read(`../data/exercise-catalog/rebuilt-${name}-from-sheet.json`)))
    .filter(Array.isArray).flat().filter((item) => item?.canonical_key && item.variation_axes));
assert.ok(sheets.length > 300, 'the sheets are read');

// --- The list covers the sheets. Equipment that is not a machine is named here, so a new machine
// exercise of the sheets fails this test until it is given its machine.
const notMachine = /^(Свой вес|Штанга|Гантел|Гир|Турник|Брусья|Диск|Трап-гриф|Гимнастические кольца|Подвесные петли|Лэндмайн|Перекладина|Скамья|Упоры|Силовая рама|Не указано|Гравитация)/;
const notMachineKeys = new Set(['rebuild_chest_50', 'rebuild_back_58']); // push-ups from a bar, a bench without settings
const machineWords = /тренаж|кроссовер|смит|гакк|гравитрон|hammer|блочн|т-гриф|рычаж|бабочк/i;
for (const exercise of sheets) {
  const key = exercise.canonical_key;
  const onMachine = !notMachineKeys.has(key) && (machineWords.test(exercise.name) || (machineWords.test(exercise.equipment ?? '') && !notMachine.test(exercise.equipment ?? '')));
  assert.equal(Boolean(rebuiltExerciseMachines[key]), onMachine, `${key} «${exercise.name}» (${exercise.equipment})`);
}

for (const [key, { profiles, fields }] of Object.entries(rebuiltExerciseMachines)) {
  assert.ok(profiles.length && profiles.every((code) => machineProfiles[code]), `${key}: known ways of loading`);
  assert.ok(fields.every((field) => machineCharacteristics.includes(field)), `${key}: only a machine's characteristics`);
  const axes = sheets.find((item) => item.canonical_key === key)?.variation_axes ?? [];
  // What the card offers as a variation is not asked again in the machine's form.
  const labels = axes.map((axis) => axis.label);
  if (labels.some((label) => /рукоять$/i.test(label))) assert.ok(!fields.includes('handle_setting'), `${key}: the handle is a variation`);
  if (labels.some((label) => /^Положение (блока|рукоят)/.test(label))) assert.ok(!fields.includes('handle_position_setting'), `${key}: the pulley is a variation`);
  if (labels.includes('Положение спинки')) assert.ok(!fields.includes('back_setting'), `${key}: the back is a variation`);
  const resolved = settingFieldsFor({ canonicalKey: key, muscleGroup: 'Ноги', onMachine: true, variationAxes: axes });
  assert.deepEqual(resolved.machine, fields, `${key}: the form has the listed characteristics`);
  // Issue #283: an axis the owner took out of the settings of this card is not asked.
  const asked = axes.filter((axis) => !(AXES_NOT_ASKED[key] ?? []).includes(axis.label));
  assert.equal(resolved.exercise.length, asked.length, `${key}: how it is done still comes from the variations`);
}

// --- The migration.
const db = new PGlite();
const rows = async (sql, values) => (await db.query(sql, values)).rows;
const uuid = (group, n) => `${group}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const alice = uuid(1, 1);
try {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated,anon;
    insert into auth.users values('${alice}');
    create table scheduled_workouts(id uuid primary key); create table scheduled_workout_exercises(id uuid primary key); create table scheduled_sets(id uuid primary key);`);
  await db.exec(read('../supabase/schema/exercises.sql'));
  for (const name of ['20261015084238_exercise_catalog_v2_foundation.sql', '20261015090011_exercise_machine_profiles.sql']) await db.exec(read(`../supabase/migrations/${name}`));
  await db.exec(read('../supabase/schema/workout-session.sql').split('create or replace function public.start_workout')[0]);
  for (const name of ['20261015100010_exercise_result_snapshots_v2.sql', '20261129160000_machine_characteristics.sql', '20261214120000_machine_per_exercise.sql']) await db.exec(read(`../supabase/migrations/${name}`));
  for (const [code, [name, category, loading]] of Object.entries(machineProfiles)) await db.query('insert into machine_profiles(code,name_ru,machine_category,loading_mechanism) values($1,$2,$3,$4)', [code, name, category, loading]);
  const keys = [...new Set([...sheets.map((item) => item.canonical_key), ...Object.keys(rebuiltExerciseMachines)])];
  for (const key of keys) await db.query(`insert into exercises(name,muscle_group,exercise_type,movement_type,canonical_key) values($1,'Спина','Силовое','Тяга',$1)`, [key]);

  const migration = read('../supabase/migrations/20261216120000_rebuilt_exercise_machines.sql');
  const links = async () => Object.fromEntries((await rows(`select e.canonical_key, array_agg(m.code order by m.code) codes
    from exercise_machine_profiles p join exercises e on e.id=p.exercise_id join machine_profiles m on m.id=p.machine_profile_id group by 1`)).map((row) => [row.canonical_key, row.codes]));
  await db.exec(migration);
  const expected = Object.fromEntries(Object.entries(rebuiltExerciseMachines).map(([key, { profiles }]) => [key, [...profiles].sort()]));
  assert.deepEqual(await links(), expected, 'the database and src/lib/rebuiltExerciseMachines.js hold the same links');
  await db.exec(migration);
  assert.deepEqual(await links(), expected, 'the migration can be run again');

  // The exercise of the issue: a gravitron pull-up takes a machine of its own, a barbell squat does not.
  const create = (key) => db.query(`insert into equipment_instances(owner_user_id,machine_profile_id,custom_name,exercise_id)
    select $1, m.id, 'Гравитрон у окна', e.id from machine_profiles m, exercises e where m.code='assisted' and e.canonical_key=$2 returning id`, [alice, key]);
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${alice}',false)`);
  assert.equal((await create('rebuild_back_17')).rows.length, 1);
  await assert.rejects(create('rebuild_legs_2'), (error) => error.code === '23514');
} finally { await db.close(); }
console.log('Rebuilt exercises are linked to their machines');
