// The owner's decision of 24 December 2026 (with #239): «Hammer» is a make of machines, so the names of
// the exercises call the machine «рычажный тренажёр». Only the names change: the equipment tag, the
// technique texts and the machines people created and named themselves keep the word. The name changes
// in the snapshots of the base, in their seeds, in the exercises of one arm and one leg and, through a
// migration, on the server: on the card and in the copies of the name that programs and workouts keep.
// This runs the migration on a disposable PostgreSQL (PGlite, no network).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { LIMB_SPLITS } from '../src/lib/exerciseLimbSplit.js';
import { implementFamilyOf } from '../src/lib/exerciseImplements.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const migration = read('../supabase/migrations/20261225120000_exercise_names_without_hammer.sql');
const RENAMED = [...migration.matchAll(/^ {2}\('(rebuild_[a-z]+_\d+)', '([^']+)', '([^']+)'\)[,;]$/gm)].map(([, key, old, name]) => ({ key, old, name }));
assert.equal(RENAMED.length, 13, 'thirteen cards of the base had «Hammer» in the name');
assert.equal(new Set(RENAMED.map((row) => row.key)).size, 13);
assert.equal(new Set(RENAMED.map((row) => row.name)).size, 13, 'the new names differ');
for (const { key, old, name } of RENAMED) {
  assert.match(old, /Hammer/, key);
  assert.doesNotMatch(name, /hammer/i, key);
  assert.match(name, / в рычажном тренажёре( |$)/, `${key}: the machine is called what it is`);
}

// --- The base and its seeds carry the new names under the same keys; a re-run of a seed cannot bring
// an old name back. The equipment keeps the make, as the owner asked. ---
// «Жим сидя в тренажёре Hammer вверх» is taken out of the live base (retired there) and was not on the
// list the owner agreed: a retired card keeps the name its history was recorded under.
const RETIRED_LIVE = new Set(['rebuild_chest_25']);
let inBase = 0;
for (const sheet of ['legs', 'chest', 'arms', 'shoulders', 'back']) {
  const exercises = JSON.parse(read(`../data/exercise-catalog/rebuilt-${sheet}-from-sheet.json`)).exercises;
  const seed = read(`../data/exercise-catalog/rebuild-${sheet}-upsert.sql`);
  for (const exercise of exercises) if (!RETIRED_LIVE.has(exercise.canonical_key)) assert.doesNotMatch(exercise.name, /hammer/i, `${exercise.canonical_key} is still named after the make`);
  assert.deepEqual([...seed.matchAll(/"name":"[^"]*Hammer[^"]*","canonical_key":"([a-z_0-9]+)"/g)].map((match) => match[1]).filter((key) => !RETIRED_LIVE.has(key)), [], `the seed of ${sheet} still names an exercise after the make`);
  for (const { key, name } of RENAMED.filter((row) => row.key.startsWith(`rebuild_${sheet}_`))) {
    const card = exercises.find((exercise) => exercise.canonical_key === key);
    if (!card) continue; // «Разгибания ног» of the lever machine exists in the live base alone
    inBase += 1;
    // Issue #178 came after: a card of a movement done with several implements now carries the name of
    // the movement alone, and the name agreed here is the one it had before that (`was`).
    assert.equal(implementFamilyOf(card)?.member.was ?? card.name, name, key);
    assert.ok(seed.includes(`"name":${JSON.stringify(card.name)},"canonical_key":"${key}"`), `the seed of ${key}`);
    assert.match(card.equipment_tag ?? card.equipment ?? '', /Hammer/, `${key}: the equipment keeps the make`);
  }
}
assert.equal(inBase, 12);
// The exercises of one arm and one leg made of these cards are created with the new names at once.
const pairs = read('../supabase/migrations/20261225110000_exercises_by_arm_and_leg.sql');
assert.doesNotMatch(pairs, /hammer/i);
let pairsOfRenamed = 0;
for (const split of LIMB_SPLITS) {
  assert.doesNotMatch(split.name + split.pair.name, /hammer/i, split.key);
  const renamed = RENAMED.find((row) => row.key === split.key);
  if (!renamed) continue;
  pairsOfRenamed += 1;
  assert.equal(split.name, renamed.name, split.key);
  assert.ok(pairs.includes(`'${split.pair.key}', '${split.pair.name}', ${split.pair.number})`), split.pair.key);
}
assert.equal(pairsOfRenamed, 6);

// --- The migration ---
const statements = migration.replace(/^--.*$/gm, '');
assert.doesNotMatch(statements, /delete from|truncate|equipment|technique|custom_name/i, 'only names change');
assert.deepEqual([...new Set([...statements.matchAll(/^set (\w+) =/gm)].map((match) => match[1]))].sort(), ['exercise_name_snapshot', 'name']);

const db = new PGlite();
const uuid = (group, n) => `${group}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TABLES = ['program_workout_exercises', 'scheduled_workout_exercises', 'workout_session_exercises'];
const [ROW, PRESS] = [RENAMED.find((row) => row.key === 'rebuild_back_24'), RENAMED.find((row) => row.key === 'rebuild_shoulders_21')];
const CARD = uuid(1, 1), SECOND = uuid(1, 2), OTHER = uuid(1, 3), RETIRED = uuid(1, 4), PRIVATE = uuid(1, 5);
const TAG = 'Рычажный тренажёр (Hammer)';
await db.exec(`
  create table public.exercises (id uuid primary key, canonical_key text unique, owner_id uuid, name text not null, equipment_tag text, technique text);
  create table public.equipment_instances (id serial primary key, custom_name text);
  ${TABLES.map((table) => `create table public.${table} (id serial primary key, exercise_id uuid references public.exercises(id), exercise_name_snapshot text);`).join('\n')}
  insert into public.exercises (id, canonical_key, owner_id, name, equipment_tag, technique) values
    ('${CARD}', '${ROW.key}', null, '${ROW.old}', '${TAG}', 'Сядьте в Hammer.'),
    ('${SECOND}', '${PRESS.key}', null, '${PRESS.old}', '${TAG}', null),
    ('${OTHER}', 'rebuild_legs_55', null, 'Становая тяга классическая в рычажном тренажёре', '${TAG}', null),
    ('${RETIRED}', 'rebuild_chest_25', null, 'Жим сидя в тренажёре Hammer вверх', 'Тренажёр', null),
    ('${PRIVATE}', 'user_own', '${uuid(2, 1)}', '${ROW.old}', null, null);
  insert into public.equipment_instances (custom_name) values ('Hammer в Меркурии');
`);
for (const table of TABLES) {
  await db.exec(`insert into public.${table} (exercise_id, exercise_name_snapshot) values
    ('${CARD}', '${ROW.old}'),          -- 1: the copy of the catalogue name
    ('${CARD}', 'Тяга сверху, Hammer'),  -- 2: worded by the person
    ('${CARD}', null),                   -- 3: no copy
    ('${SECOND}', '${PRESS.old}'),       -- 4: another renamed card
    ('${PRIVATE}', '${ROW.old}'),        -- 5: a person's own exercise of the same name
    (null, '${ROW.old}');                -- 6: no link to the base`);
}
const state = async () => ({
  exercises: (await db.query('select canonical_key, name, equipment_tag, technique from public.exercises order by id')).rows,
  machines: (await db.query('select custom_name from public.equipment_instances')).rows,
  copies: Object.fromEntries(await Promise.all(TABLES.map(async (table) => [table, (await db.query(`select exercise_name_snapshot from public.${table} order by id`)).rows.map((row) => row.exercise_name_snapshot)]))),
});
const before = await state();
await db.exec(migration);
const after = await state();
assert.deepEqual(after.exercises.map((row) => row.name), [ROW.name, PRESS.name, 'Становая тяга классическая в рычажном тренажёре', 'Жим сидя в тренажёре Hammer вверх', ROW.old],
  'the two cards are renamed; the retired card and the own exercise keep their names');
assert.deepEqual(after.exercises.map((row) => [row.equipment_tag, row.technique]), before.exercises.map((row) => [row.equipment_tag, row.technique]), 'the equipment and the technique keep the make');
assert.deepEqual(after.machines, before.machines, 'a machine a person named keeps its name');
for (const table of TABLES) {
  assert.deepEqual(after.copies[table], [ROW.name, 'Тяга сверху, Hammer', null, PRESS.name, ROW.old, ROW.old], `${table}: only the copies of the catalogue name of these cards`);
}
// The names of the base and of its copies are also right on a server that was seeded with them already.
await db.exec(migration);
assert.deepEqual(await state(), after, 'the second run changes nothing');

assert.match(read('../package.json'), /"test:catalog-db": "[^"]*node tests\/exercise-names-without-hammer-db\.mjs/);
console.log('Exercise names without «Hammer»: 13 cards and 6 exercises of one arm or leg renamed; the equipment, the technique and people\'s own machines keep the word.');
