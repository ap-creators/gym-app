// Issue #189: programs built before the catalogue rebuild keep exercises of the old catalogue. Their information
// page in a workout shows the technique clip of the new card that is the same movement, in the variation the old
// name describes; the old record keeps its own name and text.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RETIRED_EXERCISE_SUCCESSORS, retiredExerciseSuccessor, successorSelection } from '../src/lib/retiredExerciseSuccessors.js';
import { LIMB_SPLITS } from '../src/lib/exerciseLimbSplit.js';
import { normalizedVariationAxes } from '../src/lib/exerciseVariationSelection.js';
import { EXERCISE_ANIMATION_BINDINGS } from '../src/lib/exerciseAnimationBindings.js';
import { EXERCISE_ANIMATION_DIR, exerciseAnimationFile } from '../src/lib/exerciseAnimations.js';
import { workoutPart } from './workout-screen-source.mjs';

const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

// --- every exercise the old catalogue offered is matched, or listed here as having no counterpart ---
// The rebuilt catalogue has no abs exercises, burpees or farmer's walk.
const WITHOUT_SUCCESSOR = {
  '3419a7c8-e645-4717-b607-f8e00cca9baf': 'Бёрпи без отжимания',
  'a55d109a-6981-4c18-b144-f53c2fdc6b92': 'Бёрпи с отжиманием',
  '1bb75302-939d-443a-a0d6-c0c3eadb5b26': 'Фермерская прогулка с гантелями',
  'c173db45-f7cb-4230-9b8e-a292afee2eae': 'Боковая планка на предплечье',
  'efba8624-e1ad-4110-b7eb-386c802ac857': 'Подъём коленей в висе',
  '3c5fc9fe-3854-4621-baff-0ae6e3ae1fb5': 'Подъём прямых ног в висе',
  '7ffc6ed2-a1b2-4819-8f7a-73b4fa7efbe5': 'Подъём туловища лёжа',
  'c261e0b9-970b-4f7f-9460-3614082c838e': 'Роллаут с роликом для пресса',
  '0340bd88-0bd9-40ff-af47-d08bec834226': 'Скручивания в тренажёре',
  'f6cd9c4c-3cdc-43dd-920b-26f32940fe6c': 'Скручивания на верхнем блоке',
  '7d17b5df-2ff4-47cb-822f-fba5c59aa87f': 'Скручивания с поворотом корпуса',
  '7e7d540a-dca0-4073-b1db-b29e6f6379f0': 'Упражнение «Мёртвый жук»',
  '2b1ce373-7755-48a8-a870-db23596eea1a': 'Упражнение «Птица-собака»',
  '7050855d-6dd5-41fe-ab7b-8ad7de6e00b3': 'Скручивания лёжа на полу',
  'f2b017bd-f9df-4430-8f0c-3c149be66346': 'Обратные скручивания лёжа',
  '3c8e4d1c-8f3a-4668-a102-b2f869a48152': 'Планка на предплечьях',
};
const oldCatalogue = new Map(JSON.parse(read('docs/exercise-catalog-v2/required-catalog-manifest.json'))
  .map(item => [item.exercise_id, item.required_name]));
assert.equal(oldCatalogue.size, 109, 'the old catalogue: 88 new records and 21 kept from the first base');
const matched = Object.entries(RETIRED_EXERCISE_SUCCESSORS);
assert.equal(matched.length, 93);
assert.deepEqual([...matched.map(([id]) => id), ...Object.keys(WITHOUT_SUCCESSOR)].sort(), [...oldCatalogue.keys()].sort(),
  'each old exercise is either matched or listed without a counterpart, once');
for (const [id, name] of Object.entries(WITHOUT_SUCCESSOR)) assert.equal(name, oldCatalogue.get(id));
for (const [id, successor] of matched) {
  assert.equal(successor.old, oldCatalogue.get(id), 'the name beside ' + id + ' is the old record\'s');
  assert.ok(Number.isInteger(successor.number) && successor.number > 0, successor.old + ': a catalogue number');
}

// --- the options the map names exist on the new card (labels of the live catalogue, see the fixture) ---
const axesOf = JSON.parse(read('tests/fixtures/retired-successor-axes.json')).axes;
// Issue #239: how many arms or legs work is an exercise of its own. A new card that asked it has a pair
// «… в одну руку» / «… на одной ноге», a row with the same axes; an old card done with one arm borrows
// the clip of the pair, an old card done with both the clip of the card.
const pairOf = number => LIMB_SPLITS.find(split => split.pair.number === number);
const card = number => {
  const pair = pairOf(number);
  return {
    catalog_number:number,
    id:pair ? pair.pair.id : EXERCISE_ANIMATION_BINDINGS[number]?.uuid,
    variation_axes:(axesOf[pair ? pair.number : number] ?? []).map(([label, options]) => ({ label, options:(options ?? []).map(option => ({ label:option })) })),
  };
};
let borrowedFromPairs = 0;
for (const [id, listed] of matched) {
  assert.ok(axesOf[listed.number], listed.old + ': card ' + listed.number + ' is in the snapshot');
  const successor = retiredExerciseSuccessor({ id });
  const split = LIMB_SPLITS.find(item => item.number === listed.number);
  const axes = normalizedVariationAxes(card(successor.number));
  const selection = successorSelection(card(successor.number), successor.options);
  for (const [label, option] of Object.entries(successor.options)) {
    if (split && label === split.axis) {
      assert.equal(successor.number, option === split.one ? split.pair.number : split.number, listed.old + ': «' + option + '» is the ' + (option === split.one ? 'pair' : 'card itself'));
      if (option === split.one) borrowedFromPairs += 1;
      continue;
    }
    const index = axes.findIndex(axis => axis.label === label);
    assert.ok(index >= 0, successor.old + ': card ' + successor.number + ' has the axis «' + label + '»');
    assert.equal(selection[index], option, successor.old + ': «' + label + '» is «' + option + '»');
  }
  // An axis the old name does not describe keeps the card's first option, as the card itself opens.
  axes.forEach((axis, index) => {
    if (!(axis.label in successor.options)) assert.equal(selection[index], axis.options[0].label);
  });
}

assert.equal(borrowedFromPairs, 3, 'three old cards are done with one arm');

// --- a card that has animations gives a shipped file, in both themes ---
const dir = path.join('public', EXERCISE_ANIMATION_DIR);
let drawn = 0;
for (const [id, listed] of matched) {
  if (!EXERCISE_ANIMATION_BINDINGS[listed.number]) continue;
  const successor = retiredExerciseSuccessor({ id });
  drawn += 1;
  const source = card(successor.number);
  const selection = successorSelection(source, successor.options);
  for (const theme of ['light', 'dark']) {
    const file = exerciseAnimationFile(source, selection, theme);
    assert.ok(file, successor.old + ': card ' + successor.number + ' resolves a clip for ' + selection.join(', '));
    assert.ok(fs.existsSync(path.join(dir, file)), successor.old + ': ' + file + ' is shipped');
  }
}
assert.equal(drawn, 93, 'all matching historical cards resolve an approved animation');

// The rebuilt back catalogue now combines width and hand count in one choice.
const updated = JSON.parse(read('tests/fixtures/exercise-animation-axes.json'));
for (const [number, stem] of [[304, 'back-21-1-1-0'], [310, 'back-29-1-0']]) {
  const successor = matched.find(([, record]) => record.number === number)[1];
  const row = updated.find(item => item.catalog_number === number);
  const target = { ...row, variation_axes:row.axes.map(([label,options]) => ({label,options})) };
  const selection = successorSelection(target, successor.options);
  assert.equal(selection[0], 'двумя руками · средний');
  assert.equal(exerciseAnimationFile(target, selection, 'light'), stem + '-light.webp');
}

// The example of the issue: both legs, feet parallel. Since #239 the card is the exercise of both legs,
// so the choice is the feet alone; the clip is the same.
const legExtension = RETIRED_EXERCISE_SUCCESSORS['57454a7c-cb67-4531-be51-3c03d303b601'];
assert.equal(legExtension.old, 'Разгибание ног сидя в тренажёре');
assert.equal(retiredExerciseSuccessor({ id:'57454a7c-cb67-4531-be51-3c03d303b601' }).number, 45);
assert.deepEqual(successorSelection(card(45), legExtension.options), ['параллельно']);
assert.equal(exerciseAnimationFile(card(45), ['параллельно'], 'light'), '46-0-1-light.webp');
assert.equal(exerciseAnimationFile(card(45), ['параллельно'], 'dark'), '46-0-1-dark.webp');
// An old card done with one arm borrows the clip of the pair «… в одну руку».
const oneArm = retiredExerciseSuccessor({ id:'f1145880-1e90-4b4d-b85f-6aed4fa1710d' });
assert.equal(oneArm.old, 'Разгибание руки с гантелью в наклоне');
assert.equal(oneArm.number, LIMB_SPLITS.find(split => split.number === 196).pair.number);

// --- only records of the shared old catalogue borrow a clip ---
assert.ok(retiredExerciseSuccessor({ id:'57454a7c-cb67-4531-be51-3c03d303b601', owner_id:null, status:'retired' }));
assert.equal(retiredExerciseSuccessor({ id:'57454a7c-cb67-4531-be51-3c03d303b601', owner_id:'some-user' }), null);
assert.equal(retiredExerciseSuccessor({ id:EXERCISE_ANIMATION_BINDINGS[45].uuid }), null, 'a current card uses its own clip');
assert.equal(retiredExerciseSuccessor(null), null);
// The old record has no variation of its own: its information page shows no clip without the borrowed one.
assert.equal(exerciseAnimationFile({ id:'57454a7c-cb67-4531-be51-3c03d303b601', variation_axes:[] }, [], 'light'), null);

// --- wiring: the workout's information page loads the new card and shows its clip ---
const details = read('src/lib/workoutSessionExperience.js');
assert.match(details, /const successor = retiredExerciseSuccessor\(exercise\);/);
assert.match(details, /\.select\('id, catalog_number, variation_axes'\)\s*\.eq\('catalog_number', successor\.number\)\s*\.is\('owner_id', null\)/);
assert.match(details, /selection: successorSelection\(data, successor\.options\)/);
assert.match(details, /animationSource: await animationSourceRequest/);
assert.match(details, /if \(error \|\| !data\) return null;[\s\S]*catch \{\s*return null;/, 'a failed request leaves the page as it was');
const content = read('src/components/ExerciseDetailsContent.jsx');
assert.match(content, /const source = exercise\.animationSource;/);
assert.match(content, /variation\.video \? null\s*: source \? exerciseAnimationUrl\(source, source\.selection, theme\)\s*: exerciseAnimationUrl\(exercise, variation\.selection, theme\)/);
const screen = workoutPart('ExerciseInfoScreen.jsx', 'ActiveWorkout.jsx');
assert.match(screen, /const resolved = \{\s*\.\.\.\(details \|\| \{\}\),/, 'the workout passes the loaded details, animationSource included');
assert.match(screen, /getExerciseDetails\(exercise\.linkedExerciseId\)/);

console.log('Retired exercise animations: ' + matched.length + ' old exercises matched, ' + drawn + ' show a clip today.');
