// Issue #239: «Количество рук» and «Рабочие ноги» are not a setting. Each of the 44 cards of the shared
// base that asked it is two exercises now: the card, done with both arms or legs, and its pair
// «… в одну руку» / «… на одной ноге». Neither shows or asks the axis; each keeps the clips and the
// technique of its option, and together they show every clip the one card showed before.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { LIMB_SPLITS, limbSplitPairKeys } from '../src/lib/exerciseLimbSplit.js';
import { AXES_NOT_ASKED, axisRulesOf } from '../src/lib/catalogAxesNotAsked.js';
import { settingFieldsFor, catalogSettingValues } from '../src/lib/executionSettingFields.js';
import { normalizedVariationAxes, defaultVariationSelection, variationPresentation, exerciseTechniqueText } from '../src/lib/exerciseVariationSelection.js';
import { exerciseAnimationFile } from '../src/lib/exerciseAnimations.js';
import { EXERCISE_ANIMATION_BINDINGS } from '../src/lib/exerciseAnimationBindings.js';
import { rebuiltExerciseMachines, cableStationExercises, doneWithoutMachine } from '../src/lib/rebuiltExerciseMachines.js';
import { describeSettings } from '../src/lib/exerciseConfiguration.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// The axes of the 44 cards as the live base had them on 2026-12-24 (labels only).
const liveAxes = JSON.parse(read('./fixtures/limb-split-live-axes.json'));
// The live base of 2026-12-17: id -> [catalog number, name].
const live = JSON.parse(read('./fixtures/exercise-predecessors-catalog.json')).current;

// --- The list.
assert.equal(LIMB_SPLITS.length, 44);
assert.equal(LIMB_SPLITS.filter((split) => split.limb === 'arm').length, 33);
assert.equal(LIMB_SPLITS.filter((split) => split.limb === 'leg').length, 11);
const unique = (values) => assert.equal(new Set(values).size, values.length);
unique(LIMB_SPLITS.flatMap((split) => [split.id, split.pair.id]));
unique(LIMB_SPLITS.flatMap((split) => [split.key, split.pair.key]));
unique(LIMB_SPLITS.flatMap((split) => [split.name, split.pair.name]));
assert.deepEqual(LIMB_SPLITS.map((split) => split.pair.number), Array.from({ length: 44 }, (_, n) => 341 + n), 'the pairs take the catalog numbers after the last of the base');
for (const split of LIMB_SPLITS) {
  const { pair } = split;
  assert.deepEqual(Object.keys(liveAxes).includes(split.key), true, split.key);
  assert.match(pair.key, new RegExp(`^${split.key}_one_${split.limb}$`));
  assert.match(pair.key, /^[a-z][a-z0-9_]*$/);
  assert.equal(limbSplitPairKeys[pair.key], split.key);
  assert.match(pair.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  // The name says which: «в одну руку», «одной рукой», «на одной руке», «одной ноги», «на одной ноге».
  assert.match(pair.name, split.limb === 'arm' ? /в одну руку|одной рукой|на одной руке/ : /одной ноги|на одной ноге/, pair.name);
  assert.ok(!(pair.number in EXERCISE_ANIMATION_BINDINGS) && !(pair.id in live), `${pair.name}: a new row`);
  // Two cards came to the base after the snapshot of 2026-12-17 and have no clips yet.
  if (live[split.id]) assert.deepEqual(live[split.id], [split.number, split.name], split.name);
  else assert.ok(['rebuild_chest_70', 'rebuild_legs_115'].includes(split.key), split.key);
  const axis = liveAxes[split.key].find(([label]) => label === split.axis);
  assert.deepEqual(axis[1], split.axis === 'Руки и хват' ? [...split.both, split.one] : [...split.both, split.one], `${split.name}: the options of the axis`);
}

// --- What each card shows, asks and plays.
const technique = (label, option) => `1. ${label}: ${option}.`;
const axesOf = (key) => liveAxes[key].map(([label, options]) => ({ label, options: options.map((option) => ({ label: option, technique_full: technique(label, option) })) }));
const choices = (axes) => axes.reduce((all, axis) => all.flatMap((head) => axis.options.map((option) => [...head, option.label])), [[]]);
let clipsOfPairs = 0;
for (const split of LIMB_SPLITS) {
  const axes = axesOf(split.key), source_sheet = 'Упражнения (Руки) список';
  // «Сжатие кисти» was already shown without its one-option «Оборудование» (#283).
  const hidden = Object.keys(axisRulesOf({ canonical_key: split.key }).always);
  const others = liveAxes[split.key].filter(([label]) => label !== split.axis && !hidden.includes(label));
  const widths = split.both.length > 1;
  const card = { id: split.id, canonical_key: split.key, catalog_number: split.number, name: split.name, variation_axes: axes, source_sheet };
  const pair = { id: split.pair.id, canonical_key: split.pair.key, catalog_number: split.pair.number, name: split.pair.name, variation_axes: axes, source_sheet };
  // The card as it was: one exercise that asks how many arms or legs work.
  const before = { catalog_number: split.number, name: split.name, variation_axes: axes, source_sheet };
  // A workout's row knows the exercise by its id only.
  const inWorkout = (exercise) => ({ id: 'row-of-a-workout', linkedExerciseId: exercise.id, name: exercise.name, variation_axes: axes, source_sheet });

  for (const [seen, option] of [[card, widths ? null : split.both[0]], [pair, split.one], [inWorkout(card), widths ? null : split.both[0]], [inWorkout(pair), split.one]]) {
    const shown = normalizedVariationAxes(seen).map((axis) => [axis.title ?? axis.label, axis.options.map((item) => item.title ?? item.label)]);
    // No switch of arms or legs; the other switches stay as they were.
    if (option) assert.deepEqual(shown, others, `${seen.name}: shown without «${split.axis}»`);
    else assert.deepEqual(shown, [['Ширина хвата', split.both.map((label) => label.replace('двумя руками · ', ''))], ...others], `${seen.name}: the widths stay a choice`);
    // The card opens with the technique written for its option.
    if (option) assert.equal(exerciseTechniqueText(seen, variationPresentation(seen, defaultVariationSelection(seen)), null), technique(split.axis, option), seen.name);
    assert.equal(variationPresentation(seen, defaultVariationSelection(seen)).isAlternate, false);
  }

  // «Настройки выполнения» do not ask it either.
  for (const [seen, key, id] of [[card, split.key, split.id], [pair, split.pair.key, split.pair.id]]) {
    const fields = settingFieldsFor({ canonicalKey: key, exerciseId: id, muscleGroup: 'Руки', variationAxes: axes, name: seen.name });
    const asked = fields.definitions.map((definition) => [definition.label, definition.options]);
    if (widths && seen === card) {
      assert.deepEqual(asked, [['Ширина хвата', split.both], ...others], `${seen.name}: asks the width`);
      assert.deepEqual(fields.definitions[0].titles, Object.fromEntries(split.both.map((label) => [label, label.replace('двумя руками · ', '')])));
      assert.equal(fields.definitions[0].field, 'variation:Руки и хват', 'the stored field is the catalog one');
      // A choice of one arm remembered from before is not offered on this card.
      assert.equal(catalogSettingValues({ 'variation:Руки и хват': 'одной рукой' }, fields.definitions)['variation:Руки и хват'], null);
    } else {
      assert.deepEqual(asked, others, `${seen.name}: «Настройки выполнения» without «${split.axis}»`);
    }
    assert.ok(AXES_NOT_ASKED[key], key);
    assert.deepEqual(Object.keys(axisRulesOf(seen)).sort(), ['always', 'first', 'shownAs', 'without']);
  }

  // The clips: the card plays what «две» played, the pair what «одна» played, and nothing is lost.
  // A choice of the card or the pair, written out as the choice of the one card of before.
  const always = axisRulesOf({ canonical_key: split.key }).always;
  const fullChoice = (choice, limb) => {
    const rest = [...choice];
    return liveAxes[split.key].map(([label]) => (label === split.axis ? (limb ?? rest.shift()) : hidden.includes(label) ? always[label] : rest.shift()));
  };
  const was = new Map(choices(axes).map((choice) => [choice.join(' + '), exerciseAnimationFile(before, choice, 'light')]));
  for (const seen of [card, inWorkout(card)]) {
    for (const choice of choices(normalizedVariationAxes(seen))) {
      const full = fullChoice(choice, widths ? null : split.both[0]);
      assert.equal(exerciseAnimationFile(seen, choice, 'light'), was.get(full.join(' + ')), `${seen.name}: ${choice.join(', ')}`);
    }
  }
  for (const seen of [pair, inWorkout(pair)]) {
    for (const choice of choices(normalizedVariationAxes(seen))) {
      const full = fullChoice(choice, split.one);
      assert.equal(exerciseAnimationFile(seen, choice, 'dark'), was.get(full.join(' + '))?.replace('-light.', '-dark.') ?? null, `${seen.name}: ${choice.join(', ')}`);
      if (was.get(full.join(' + '))) clipsOfPairs += 1;
    }
  }
  assert.equal(choices(normalizedVariationAxes(card)).length + choices(normalizedVariationAxes(pair)).length, choices(axes).length, `${split.name}: every choice of before is a choice of one of the two`);

  // The machine: the pair is done where its card is.
  assert.deepEqual(rebuiltExerciseMachines[split.pair.key], rebuiltExerciseMachines[split.key], split.pair.name);
  assert.equal(cableStationExercises.has(split.pair.key), cableStationExercises.has(split.key), split.pair.name);
  assert.equal(doneWithoutMachine({ canonicalKey: split.pair.key }), doneWithoutMachine({ canonicalKey: split.key }));
}
assert.ok(clipsOfPairs >= 100, `the pairs play the clips drawn for one arm or leg (${clipsOfPairs})`);

// «Сжатие кисти» had a rule of its own (#283, one-option «Оборудование»): the card and the pair keep it.
for (const key of ['rebuild_arms_53', 'rebuild_arms_53_one_arm']) {
  assert.deepEqual(Object.keys(axisRulesOf({ canonical_key: key }).always).sort(), ['Количество рук', 'Оборудование']);
  assert.deepEqual([...AXES_NOT_ASKED[key]].sort(), ['Количество рук', 'Оборудование']);
}
// A user's own exercise keeps its axes, whatever key it carries.
assert.deepEqual(normalizedVariationAxes({ owner_id: 'me', canonical_key: 'rebuild_arms_17', variation_axes: [{ label: 'Количество рук', options: ['две', 'одна'] }] }).length, 1);
// How a width of the back rows reads in the card's line.
assert.deepEqual(describeSettings({ 'variation:Руки и хват': 'двумя руками · широкий' }), ['Широкий хват']);
assert.deepEqual(describeSettings({ 'variation:Руки и хват': 'одной рукой' }), ['В одну руку']);

// --- The migration: a pair is a copy of its card under a new id, key, name and number.
const sql = read('../supabase/migrations/20261225110000_exercises_by_arm_and_leg.sql');
for (const split of LIMB_SPLITS) {
  assert.ok(sql.includes(`('${split.key}', '${split.pair.id}'::uuid, '${split.pair.key}', '${split.pair.name}', ${split.pair.number})`), `${split.pair.name}: in the migration as in the list`);
}
assert.equal((sql.match(/::uuid, 'rebuild_/g) ?? []).length, 44);
const db = new PGlite();
const rows = async (query, values) => (await db.query(query, values)).rows;
try {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated,anon;`);
  await db.exec(read('../supabase/schema/exercises.sql'));
  for (const name of ['20261015084238_exercise_catalog_v2_foundation.sql', '20261015090011_exercise_machine_profiles.sql']) await db.exec(read(`../supabase/migrations/${name}`));
  for (const name of ['20261113102000_add_exercise_muscle_tags.sql', '20261113114000_exercise_equipment_source_tag.sql']) await db.exec(read(`../supabase/migrations/${name}`));
  // The live base numbers its cards and keeps their axes; these columns came to it outside the migrations.
  await db.exec(`alter table public.exercises add column if not exists catalog_number integer;
    alter table public.exercises add column if not exists variation_axes jsonb not null default '[]'::jsonb check (jsonb_typeof(variation_axes) = 'array');
    create unique index if not exists exercises_catalog_number_unique_idx on public.exercises (catalog_number) where catalog_number is not null;
    insert into machine_profiles(code,name_ru,machine_category,loading_mechanism) values ('test_stack','Блочный со стеком','selectorized','stack'),('test_lever','Рычажный','plate_loaded_lever','plates');`);
  const scott = LIMB_SPLITS.find((split) => split.key === 'rebuild_arms_17'), pushdown = LIMB_SPLITS.find((split) => split.key === 'rebuild_arms_25'), swing = LIMB_SPLITS.find((split) => split.key === 'rebuild_legs_102');
  for (const split of [scott, pushdown, swing]) {
    await db.query(`insert into exercises(id,name,muscle_group,exercise_type,movement_type,canonical_key,catalog_number,source_sheet,source_row,description,variation_axes,muscle_tags,equipment_tag,status)
      values($1,$2,'Руки','Силовое','Сгибание',$3,$4,'Упражнения (Руки) список',17,$5,$6,'["Бицепс"]','Тренажёр','legacy')`,
    [split.id, split.name, split.key, split.number, `Техника: ${split.name}`, JSON.stringify(axesOf(split.key))]);
  }
  // A person's own exercise with a key of the list is nobody's card.
  await db.exec(`insert into auth.users values('10000000-0000-4000-8000-000000000001');`);
  await db.exec(`insert into exercise_machine_profiles select '${scott.id}', id from machine_profiles;
    insert into exercise_machine_profiles select '${pushdown.id}', id from machine_profiles where code='test_stack';`);
  await db.exec(sql);
  await db.exec(sql); // can be run again
  const made = await rows(`select id, canonical_key, name, catalog_number, source_sheet, source_row, description, variation_axes, muscle_tags, equipment_tag, status, muscle_group from exercises where canonical_key like '%\\_one\\_%' order by catalog_number`);
  assert.deepEqual(made.map((row) => row.canonical_key).sort(), [scott, pushdown, swing].map((split) => split.pair.key).sort(), 'a pair only for the cards the base holds');
  for (const split of [scott, pushdown, swing]) {
    const row = made.find((item) => item.canonical_key === split.pair.key);
    const [source] = await rows('select * from exercises where id=$1', [split.id]);
    assert.deepEqual([row.id, row.name, row.catalog_number], [split.pair.id, split.pair.name, split.pair.number]);
    assert.equal(row.source_row, null, 'a pair is no row of the sheet');
    for (const column of ['source_sheet', 'description', 'variation_axes', 'muscle_tags', 'equipment_tag', 'status', 'muscle_group']) assert.deepEqual(row[column], source[column], `${split.pair.name}: ${column} of its card`);
    assert.deepEqual([source.name, source.catalog_number, source.canonical_key], [split.name, split.number, split.key], 'the card itself is not changed');
  }
  const linked = async (id) => (await rows('select m.code from exercise_machine_profiles p join machine_profiles m on m.id=p.machine_profile_id where p.exercise_id=$1 order by 1', [id])).map((row) => row.code);
  assert.deepEqual(await linked(scott.pair.id), ['test_lever', 'test_stack'], 'the machines of its card');
  assert.deepEqual(await linked(swing.pair.id), []);
  // «Разгибания рук стоя в кроссовере» is done at a crossover: its pair gets no machine, whatever the card still had.
  assert.ok(cableStationExercises.has(pushdown.pair.key));
  assert.deepEqual(await linked(pushdown.pair.id), []);
  assert.deepEqual(await linked(pushdown.id), ['test_stack'], 'the links of the card are another migration’s');
} finally {
  await db.close();
}

console.log(`Arms and legs are in the name: 44 pairs, ${clipsOfPairs} clips of one arm or leg.`);
