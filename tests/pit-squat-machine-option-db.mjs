// Issues #280 and #282: «Приседания из ямы» is the common name of the belt squat, done with a belt or
// in a machine. The card of the base (`rebuild_legs_12`, catalogue number 11) is renamed and gets the
// choice «Оборудование» (пояс / тренажёр) in the snapshot of the base, in its seed and, through a
// migration, on the server; the clip drawn for the belt stays with «пояс» and is never shown for the
// machine. This runs the migration on a disposable PostgreSQL (PGlite, no network).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { exerciseAnimationFile } from '../src/lib/exerciseAnimations.js';
import { EXERCISE_ANIMATIONS, EXERCISE_ANIMATION_AVAILABLE } from '../src/lib/exerciseAnimationManifest.js';
import { EXERCISE_ANIMATION_BINDINGS } from '../src/lib/exerciseAnimationBindings.js';
import { normalizeCatalogSearch } from '../src/lib/exerciseCatalogV2.js';
import { exerciseEquipmentTags, exerciseTechniqueText, variationPresentation } from '../src/lib/exerciseVariationSelection.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const OLD = 'Приседания с поясным отягощением';
const NEW = 'Приседания из ямы';
const KEY = 'rebuild_legs_12';
const STANCES = ['шире плеч', 'на ширине плеч'];

// --- The base and its seed carry the new name and the new choice under the same key ---
const legs = JSON.parse(read('../data/exercise-catalog/rebuilt-legs-from-sheet.json')).exercises;
const card = legs.find((exercise) => exercise.canonical_key === KEY);
assert.equal(card.name, NEW);
assert.equal(card.source_row, 12, 'the exercise keeps its row and key');
assert.ok(!legs.some((exercise) => exercise.name === OLD));
assert.deepEqual(card.variation_axes.map((axis) => [axis.label, axis.options.map((option) => option.label)]),
  [['Постановка ног', STANCES], ['Оборудование', ['пояс', 'тренажёр']]],
  'the new choice comes after the old one, and its first option is what the card was');
const gear = card.variation_axes[1];
assert.deepEqual(gear.options.map((option) => option.equipment_tag), ['Пояс с отягощением', 'Тренажёр']);
for (const option of gear.options) {
  assert.ok(option.technique_full.startsWith('1. ') && option.technique_change && option.variation_description);
  assert.equal(option.description, option.variation_description + '\n\nИзменение техники: ' + option.technique_change);
}
assert.match(gear.options[1].technique_full, /платформу тренажёра/);
assert.match(gear.options[1].technique_full, /пристегните его к рычагу/);
const seed = read('../data/exercise-catalog/rebuild-legs-upsert.sql');
assert.ok(seed.includes(JSON.stringify(card)), 'the seed holds the same card as the snapshot');
assert.ok(!seed.includes(`"name":"${OLD}"`), 'a re-run of the seed must not bring the old name back');

// --- What the screen shows for each choice ---
const live = { id: EXERCISE_ANIMATION_BINDINGS[11].uuid, catalog_number: 11, canonical_key: KEY, source_sheet: 'Упражнения (Ноги) список', ...card };
assert.deepEqual(exerciseEquipmentTags(live, ['шире плеч', 'пояс']), ['Пояс с отягощением']);
assert.deepEqual(exerciseEquipmentTags(live, ['шире плеч', 'тренажёр']), ['Пояс с отягощением', 'Тренажёр']);
assert.match(exerciseTechniqueText(live, variationPresentation(live, ['шире плеч', 'тренажёр']), 1), /^1\. Встаньте на платформу тренажёра/);
assert.match(exerciseTechniqueText(live, variationPresentation(live, ['шире плеч', 'пояс']), 1), /^1\. Встаньте на две устойчивые опоры/);
for (const stance of card.variation_axes[0].options) {
  const machine = variationPresentation(live, [stance.label, 'тренажёр']);
  for (const axis of [null, 0]) { // Opening the workout selection, then switching stance.
    const text = exerciseTechniqueText(live, machine, axis);
    assert.ok(text.includes(stance.technique_change));
    assert.equal(text.replace(' ' + stance.technique_change, ''), gear.options[1].technique_full);
    assert.doesNotMatch(text, /свободно проходило между ногами/);
  }
  const belt = variationPresentation(live, [stance.label, 'пояс']);
  assert.equal(exerciseTechniqueText(live, belt, 0), stance.technique_full);
}

// The clips of the belt keep their file names; the machine has its own render key.
assert.deepEqual(EXERCISE_ANIMATIONS['12'], [['Постановка ног', STANCES]], 'the drawn belt clips keep their coordinates');
assert.deepEqual(EXERCISE_ANIMATIONS['12-machine'], [['Постановка ног', STANCES]]);
for (const index of STANCES.keys()) assert.ok(EXERCISE_ANIMATION_AVAILABLE.has(`12-machine-${index}`));
for (const theme of ['light', 'dark']) {
  STANCES.forEach((stance, index) => {
    assert.equal(exerciseAnimationFile(live, [stance, 'пояс'], theme), `12-${index}-${theme}.webp`);
    assert.equal(exerciseAnimationFile(live, [stance], theme), `12-${index}-${theme}.webp`, 'no choice of equipment yet: the belt');
    assert.equal(exerciseAnimationFile(live, [stance, 'тренажёр'], theme),
      `12-machine-${index}-${theme}.webp`, 'the machine shows its own clip for this stance');
  });
  assert.equal(exerciseAnimationFile(live, undefined, theme), `12-0-${theme}.webp`);
  // The server before the migration (one choice) shows no wrong clip either: it shows none.
  const before = { ...live, variation_axes: [card.variation_axes[0]] };
  assert.equal(exerciseAnimationFile(before, ['шире плеч'], theme), null);
}
// A person's own exercise of the same name is not the card of the base.
assert.equal(exerciseAnimationFile({ ...live, owner_id: 'someone' }, ['шире плеч', 'пояс'], 'light'), null);

// The search finds the card by its new name and, through the hidden search name, by the old one.
// The library is loaded as text: it talks to Supabase, which a test has not.
globalThis.__pitSquatSearch = { normalizeCatalogSearch };
const library = read('../src/lib/exerciseLibrary.js')
  .replace("import { supabase } from './supabase.js';", 'const supabase = null;')
  .replace("import { normalizeCatalogSearch } from './exerciseCatalogV2.js';", 'const normalizeCatalogSearch = globalThis.__pitSquatSearch.normalizeCatalogSearch;')
  .replace("import { signVariationMedia } from './exerciseVariationSelection.js';", 'const signVariationMedia = async axes => axes;')
  // The cards of one movement are one row of a list (#178): the real module, by its full address,
  // since a module read from a data: address cannot follow a relative one.
  .replace("from './exerciseImplements.js';", `from ${JSON.stringify(new URL('../src/lib/exerciseImplements.js', import.meta.url).href)};`)
  .replace("import.meta.env.VITE_EXERCISE_CATALOG_V2 === 'true'", 'true');
const { exerciseMatchesSearch } = await import('data:text/javascript;base64,' + Buffer.from(library).toString('base64'));
const listed = { ...live, aliases: [{ alias: OLD }] };
for (const query of ['из ямы', 'приседания из ямы', 'пояс', 'с поясным отягощением']) assert.ok(exerciseMatchesSearch(listed, query), query);
assert.ok(!exerciseMatchesSearch(live, 'пояс'), 'without the hidden name the old word finds nothing: the migration adds it');

// --- The migration ---
const migration = read('../supabase/migrations/20261223120000_pit_squat_machine_option.sql');
assert.doesNotMatch(migration, /delete from|truncate|drop |\bexercise_id\s*=\s*'/i, 'only the name and the choices change');
assert.ok(migration.includes(JSON.stringify([gear])), 'the migration adds exactly the choice of the snapshot');

const db = new PGlite();
const uuid = (group, n) => `${group}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PIT = uuid(1, 1), BOSU = uuid(1, 2), PRIVATE = uuid(1, 3);
const TABLES = ['program_workout_exercises', 'scheduled_workout_exercises', 'workout_session_exercises'];
const stanceOnly = JSON.stringify([card.variation_axes[0]]).replaceAll("'", "''");
await db.exec(`
  create table public.exercises (id uuid primary key, canonical_key text unique, owner_id uuid, name text not null, variation_axes jsonb);
  create table public.exercise_aliases (id serial primary key, exercise_id uuid not null references public.exercises(id), alias text not null, language text not null, alias_type text not null);
  create unique index on public.exercise_aliases (exercise_id, language, lower(btrim(alias)));
  ${TABLES.map((table) => `create table public.${table} (id serial primary key, exercise_id uuid references public.exercises(id), exercise_name_snapshot text);`).join('\n')}
  insert into public.exercises (id, canonical_key, owner_id, name, variation_axes) values
    ('${PIT}', '${KEY}', null, '${OLD}', '${stanceOnly}'::jsonb),
    ('${BOSU}', 'rebuild_legs_13', null, 'Приседания на BOSU', '${stanceOnly}'::jsonb),
    ('${PRIVATE}', null, '${uuid(2, 1)}', '${NEW}', '[]'::jsonb);
`);
for (const table of TABLES) {
  await db.exec(`insert into public.${table} (exercise_id, exercise_name_snapshot) values
    ('${PIT}', '${OLD}'),                -- 1: the copy of the catalogue name
    ('${PIT}', 'Присед с поясом'),       -- 2: worded by the person
    ('${PIT}', null),                    -- 3: no copy
    ('${PRIVATE}', '${OLD}'),            -- 4: a person's own exercise named the old way
    (null, '${OLD}'),                    -- 5: a line without a link to the base
    ('${BOSU}', 'Приседания на BOSU');`);
}

const state = async () => ({
  aliases: (await db.query('select exercise_id, alias, language, alias_type from public.exercise_aliases order by id')).rows,
  cards: Object.fromEntries((await db.query('select id, name, variation_axes from public.exercises')).rows
    .map((row) => [row.id, [row.name, row.variation_axes]])),
  copies: Object.fromEntries(await Promise.all(TABLES.map(async (table) =>
    [table, (await db.query(`select exercise_name_snapshot as name from public.${table} order by id`)).rows.map((row) => row.name)]))),
});

await db.exec(migration);
const after = await state();
assert.equal(after.cards[PIT][0], NEW, 'the card of the base is renamed');
assert.deepEqual(after.aliases, [{ exercise_id: PIT, alias: OLD, language: 'ru', alias_type: 'legacy' }], 'the old name is a hidden search name of this card only');
assert.deepEqual(after.cards[PIT][1], card.variation_axes, 'the server holds the choices of the snapshot, in its order');
assert.deepEqual(after.cards[BOSU], ['Приседания на BOSU', [card.variation_axes[0]]], 'another card is untouched');
assert.deepEqual(after.cards[PRIVATE], [NEW, []], 'a person\'s own exercise is untouched');
for (const table of TABLES) {
  assert.deepEqual(after.copies[table], [NEW, 'Присед с поясом', null, OLD, OLD, 'Приседания на BOSU'], table);
  const { rows } = await db.query(`select count(*)::int as n from public.${table} where exercise_id = $1`, [PIT]);
  assert.equal(rows[0].n, 3, 'the exercise is the same one: nothing points elsewhere (' + table + ')');
}

// A second run changes nothing: the choice is not added twice.
await db.exec(migration);
assert.deepEqual(await state(), after);

console.log('pit-squat-machine-option-db: ok');
