// Issue #236: the seated machine exercise for the outer thigh is «Отведение ног сидя в тренажёре», not
// «Разведение…», and its equipment tag is «Тренажёр отведения ног». The name changes in the snapshot of the base, in its seed and, through a migration, on
// the server: on the card and in the copies of the name that programs and workouts keep. This runs the
// migration on a disposable PostgreSQL (PGlite, no network).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const OLD = 'Разведение ног сидя в тренажёре';
const NEW = 'Отведение ног сидя в тренажёре';
const OLD_TAG = 'Тренажёр разведения ног';
const NEW_TAG = 'Тренажёр отведения ног';

// --- The base and its seed carry the new name under the same key ---
const legs = JSON.parse(read('../data/exercise-catalog/rebuilt-legs-from-sheet.json')).exercises;
const card = legs.find((exercise) => exercise.canonical_key === 'rebuild_legs_90');
assert.equal(card.name, NEW);
assert.equal(card.source_row, 90, 'the exercise keeps its row and key');
assert.equal(card.movement_filter_type, 'Отведение');
assert.equal(card.equipment_tag, NEW_TAG);
assert.ok(!legs.some((exercise) => exercise.equipment_tag === OLD_TAG));
assert.ok(!legs.some((exercise) => exercise.name === OLD));
const seed = read('../data/exercise-catalog/rebuild-legs-upsert.sql');
assert.ok(seed.includes(`"name":"${NEW}","canonical_key":"rebuild_legs_90"`));
assert.ok(!seed.includes(`"name":"${OLD}"`), 'a re-run of the seed must not bring the old name back');
assert.ok(seed.includes(`"equipment_tag":"${NEW_TAG}"`) && !seed.includes(OLD_TAG));

// --- The migration ---
const migration = read('../supabase/migrations/20261222120000_rename_seated_hip_abduction.sql');
assert.doesNotMatch(migration, /delete from|truncate|\bexercise_id\s*=\s*'/i, 'only names change');

const db = new PGlite();
const uuid = (group, n) => `${group}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ABDUCTION = uuid(1, 1), ADDUCTION = uuid(1, 2), RETIRED = uuid(1, 3), PRIVATE = uuid(1, 4);
const TABLES = ['program_workout_exercises', 'scheduled_workout_exercises', 'workout_session_exercises'];
await db.exec(`
  create table public.exercises (id uuid primary key, canonical_key text unique, owner_id uuid, name text not null, equipment_tag text);
  ${TABLES.map((table) => `create table public.${table} (id serial primary key, exercise_id uuid references public.exercises(id), exercise_name_snapshot text);`).join('\n')}
  insert into public.exercises (id, canonical_key, owner_id, name, equipment_tag) values
    ('${ABDUCTION}', 'rebuild_legs_90', null, '${OLD}', '${OLD_TAG}'),
    ('${ADDUCTION}', 'rebuild_legs_89', null, 'Сведение ног сидя в тренажёре', 'Тренажёр сведения ног'),
    ('${RETIRED}', 'seated_hip_abduction', null, '${NEW}', null),
    ('${PRIVATE}', 'user_own', '${uuid(2, 1)}', '${OLD}', '${OLD_TAG}');
`);
for (const table of TABLES) {
  await db.exec(`insert into public.${table} (exercise_id, exercise_name_snapshot) values
    ('${ABDUCTION}', '${OLD}'),              -- 1: the copy of the catalogue name
    ('${ABDUCTION}', 'Отведения на ягодицы'), -- 2: worded by the person
    ('${ABDUCTION}', null),                   -- 3: no copy
    ('${PRIVATE}', '${OLD}'),                 -- 4: a person's own exercise of the same name
    (null, '${OLD}'),                         -- 5: a line without a link to the base
    ('${ADDUCTION}', 'Сведение ног сидя в тренажёре');`);
}

const state = async () => ({
  names: Object.fromEntries((await db.query('select id, name from public.exercises')).rows.map((row) => [row.id, row.name])),
  tags: Object.fromEntries((await db.query('select id, equipment_tag from public.exercises')).rows.map((row) => [row.id, row.equipment_tag])),
  copies: Object.fromEntries(await Promise.all(TABLES.map(async (table) =>
    [table, (await db.query(`select exercise_name_snapshot as name from public.${table} order by id`)).rows.map((row) => row.name)]))),
});

await db.exec(migration);
const after = await state();
assert.equal(after.names[ABDUCTION], NEW, 'the card of the base is renamed');
assert.equal(after.names[ADDUCTION], 'Сведение ног сидя в тренажёре');
assert.equal(after.names[PRIVATE], OLD, 'a person names their own exercise as they like');
assert.deepEqual(after.tags, { [ABDUCTION]: NEW_TAG, [ADDUCTION]: 'Тренажёр сведения ног', [RETIRED]: null, [PRIVATE]: OLD_TAG });
for (const table of TABLES) {
  assert.deepEqual(after.copies[table],
    [NEW, 'Отведения на ягодицы', null, OLD, OLD, 'Сведение ног сидя в тренажёре'], table);
}
// The exercise is the same one: nothing points elsewhere.
for (const table of TABLES) {
  const { rows } = await db.query(`select count(*)::int as n from public.${table} where exercise_id = $1`, [ABDUCTION]);
  assert.equal(rows[0].n, 3, table);
}

// A second run changes nothing.
await db.exec(migration);
assert.deepEqual(await state(), after);

console.log('rename-seated-hip-abduction-db: ok');
