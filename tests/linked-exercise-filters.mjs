// Linked filters of the exercise lists (#254): «Группа мышц» → «Оборудование» → «Тип движения».
// Each list offers only what the filters above it leave, so the three filters never end in an empty list.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeCatalogSearch } from '../src/lib/exerciseCatalogV2.js';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

globalThis.__linkedFiltersTest = { normalizeCatalogSearch };
const source = read('src/lib/exerciseLibrary.js')
  .replace("import { supabase } from './supabase.js';", 'const supabase = null;')
  .replace("import { normalizeCatalogSearch } from './exerciseCatalogV2.js';", 'const normalizeCatalogSearch = globalThis.__linkedFiltersTest.normalizeCatalogSearch;')
  .replace("import { signVariationMedia } from './exerciseVariationSelection.js';", 'const signVariationMedia = async axes => axes;')
  // The cards of one movement are one row of a list (#178): the real module, by its full address,
  // since a module read from a data: address cannot follow a relative one.
  .replace("from './exerciseImplements.js';", `from ${JSON.stringify(new URL('../src/lib/exerciseImplements.js', import.meta.url).href)};`)
  .replace("import.meta.env.VITE_EXERCISE_CATALOG_V2 === 'true'", 'true');
const library = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const { linkedExerciseFilters, filterExerciseList, exerciseMovementFilterOptions, exerciseMuscleGroupFilterOptions } = library;

// The five sheets of the rebuilt base, as the app lists them.
const base = [['legs', 'Ноги'], ['chest', 'Грудь'], ['arms', 'Руки'], ['shoulders', 'Плечи'], ['back', 'Спина']]
  .flatMap(([file, group]) => {
    const snapshot = JSON.parse(read(`data/exercise-catalog/rebuilt-${file}-from-sheet.json`));
    return snapshot.exercises.map(row => ({
      ...row, id: `${file}-${row.source_row}`, owner_id: null, muscle_group: group, source_sheet: snapshot.source_sheet,
    }));
  });
assert.equal(base.length, 344);

// The case of the issue: with «Грудные» and «Штанга» there is no «Присед».
const chestBarbell = linkedExerciseFilters(base, { muscleGroup: 'Грудные', equipment: 'Штанга' });
assert.deepEqual(chestBarbell.movementTypes, ['Все', 'Жим']);
assert(!chestBarbell.movementTypes.includes('Присед'));
assert(!linkedExerciseFilters(base, { muscleGroup: 'Грудные' }).equipmentOptions.includes('Гакк'),
  'A chest exercise has no hack machine');
assert(linkedExerciseFilters(base, { muscleGroup: 'ППБ', equipment: 'Штанга' }).movementTypes.includes('Присед'));

// Nothing is chosen: every list is whole, the first one without the groups that have no exercises.
const open = linkedExerciseFilters(base);
assert.deepEqual(open.selected, { muscleGroup: 'Все', equipment: 'Все', movementType: 'Все', classicOnly: false });
assert.deepEqual(open.movementTypes, exerciseMovementFilterOptions(base));
assert(open.equipmentOptions.includes('Кроссовер'), 'Specialised machines of the sheets stay in the list');
assert(!open.muscleGroups.includes('Пресс') && !open.muscleGroups.includes('Всё тело'),
  'A group without exercises is not offered');
for (const options of [open.muscleGroups, open.equipmentOptions, open.movementTypes]) {
  assert.equal(options[0], 'Все');
  assert.equal(new Set(options).size, options.length, `No value is listed twice: ${options.join(', ')}`);
}

// Every path a person can take through the three lists ends in at least one exercise.
let paths = 0;
for (const muscleGroup of open.muscleGroups) {
  const second = linkedExerciseFilters(base, { muscleGroup });
  for (const equipment of second.equipmentOptions) {
    const third = linkedExerciseFilters(base, { muscleGroup, equipment });
    assert.equal(new Set(third.movementTypes).size, third.movementTypes.length);
    for (const movementType of third.movementTypes) {
      paths += 1;
      assert(filterExerciseList(base, { muscleGroup, equipment, movementType }).length > 0,
        `${muscleGroup} / ${equipment} / ${movementType} is offered but has no exercises`);
    }
  }
}
assert(paths > 300);

// A change above keeps what still fits below and drops the rest to «Все».
assert.deepEqual(linkedExerciseFilters(base, { muscleGroup: 'ППБ', equipment: 'Штанга', movementType: 'Жим' }).selected,
  { muscleGroup: 'ППБ', equipment: 'Штанга', movementType: 'Все', classicOnly: false }, 'The barbell stays, the press does not');
assert.deepEqual(linkedExerciseFilters(base, { muscleGroup: 'Грудные', equipment: 'Гакк', movementType: 'Присед' }).selected,
  { muscleGroup: 'Грудные', equipment: 'Все', movementType: 'Все', classicOnly: false });
assert.deepEqual(linkedExerciseFilters(base, { muscleGroup: 'Грудные', equipment: 'Штанга', movementType: 'Жим' }).selected,
  { muscleGroup: 'Грудные', equipment: 'Штанга', movementType: 'Жим', classicOnly: false });
// The lists above are not narrowed by a choice below: the person can always go back and change them.
assert.deepEqual(linkedExerciseFilters(base, { movementType: 'Присед' }).muscleGroups, open.muscleGroups);
assert.deepEqual(linkedExerciseFilters(base, { equipment: 'Штанга', movementType: 'Присед' }).equipmentOptions, open.equipmentOptions);

// Issue #365: the seated row is done at the crossover or at the cable row machine (the switch «Тренажер»),
// so its three cards are found under both, in the filter and in the search. Before, the filter
// «Блочный тренажёр» and the word «блочный» did not bring them: the owner took the exercise for missing.
const seatedRows = ['Горизонтальная тяга прямым хватом', 'Горизонтальная тяга параллельным хватом', 'Горизонтальная тяга обратным хватом'];
const namesOf = list => list.map(exercise => exercise.name);
for (const equipment of ['Блочный тренажёр', 'Кроссовер']) {
  const found = namesOf(filterExerciseList(base, { equipment }));
  for (const name of seatedRows) assert(found.includes(name), `${name} is listed under «${equipment}»`);
}
for (const query of ['блочный тренажёр', 'горизонтальная тяга в блочном тренажёре', 'Горизонтальная тяга в кроссовере', 'тяга блочн', 'горизонтальная кроссовер']) {
  const found = namesOf(filterExerciseList(base, { query }));
  for (const name of seatedRows) assert(found.includes(name), `${name} is found by «${query}»`);
}
assert.deepEqual(library.exerciseEquipmentChoices(base.find(exercise => exercise.name === seatedRows[1])), ['Кроссовер', 'Блочный тренажёр']);
// The card «… в одну руку» keeps the switch, in the shape the real base holds it.
const oneArmRow = { id: 'pair', name: 'Горизонтальная тяга обратным хватом в одну руку', owner_id: null, muscle_group: 'Спина', equipment: 'Кроссовер',
  variation_axes: [{ label: 'Руки и хват', options: [{ label: 'двумя руками · средний' }, { label: 'одной рукой' }] },
    { label: 'Тренажер', options: [{ label: 'блочный тренажер', equipment_tag: 'Блочный тренажёр' }, { label: 'кроссовер', equipment_tag: 'Кроссовер' }] }] };
assert.equal(filterExerciseList([oneArmRow], { equipment: 'Блочный тренажёр', query: 'блочный' }).length, 1);
assert.deepEqual(linkedExerciseFilters([oneArmRow]).equipmentOptions, ['Все', 'Блочный тренажёр', 'Кроссовер']);
// Only the machine of the card counts: a squat that can take dumbbells is not an exercise of «Гантели»,
// and a card without the switch is listed where it was.
const weighted = { id: 'w', name: 'Приседания на одной ноге', owner_id: null, muscle_group: 'Ноги', equipment: 'Свой вес',
  variation_axes: [{ label: 'Отягощение', options: [{ label: 'без отягощения' }, { label: 'гантели', equipment_tag: 'Гантели' }] }] };
assert.deepEqual(library.exerciseEquipmentChoices(weighted), ['Свой вес']);
assert.equal(filterExerciseList([weighted], { equipment: 'Гантели' }).length, 0);
for (const exercise of base) {
  const machines = (exercise.variation_axes ?? []).some(axis => axis.label === 'Тренажер');
  if (!machines) assert.equal(library.exerciseEquipmentChoices(exercise).length, 1, `${exercise.name}: one equipment, as before`);
}
assert.equal(base.filter(exercise => (exercise.variation_axes ?? []).some(axis => axis.label === 'Тренажер')).length, 3,
  'Only the three seated rows have the switch «Тренажер»');

// Own exercises: their own groups are offered, and only the groups that are used.
const mine = [
  { id: 'm1', name: 'Наклоны головы', owner_id: 'me', muscle_group: 'Шея', equipment: 'Свой вес' },
  { id: 'm2', name: 'Жим гантелей сидя', owner_id: 'me', muscle_group: 'Плечи', equipment: 'Гантели' },
];
const own = linkedExerciseFilters(mine, { muscleGroup: 'Шея' }, { muscleGroupOptions: exerciseMuscleGroupFilterOptions(mine) });
assert.deepEqual(own.muscleGroups, ['Все', 'Плечи', 'Шея']);
assert.deepEqual(own.equipmentOptions, ['Все', 'Свой вес']);
assert.deepEqual(linkedExerciseFilters([], { muscleGroup: 'Грудные', equipment: 'Штанга' }),
  { muscleGroups: ['Все'], equipmentOptions: ['Все'], movementTypes: ['Все'], hasClassics: false,
    selected: { muscleGroup: 'Все', equipment: 'Все', movementType: 'Все', classicOnly: false } });

// Both lists of exercises use the linked filters and write the corrected choice back.
const browser = read('src/components/TrainingExerciseBrowser.jsx');
const picker = read('src/components/ExerciseLibraryPicker.jsx');
assert.match(browser, /linkedExerciseFilters\(sourceExercises, choice,\s*\{ muscleGroupOptions: exerciseMuscleGroupFilterOptions\(mine\) \}\)/);
assert.match(browser, /function chooseFilter\(change\) \{ setFilterChoice\(linkedFilters\(\{ muscleGroup, equipment, movementType, classicOnly, \.\.\.change \}\)\.selected\); \}/);
assert.match(browser, /query, muscleGroup, equipment, movementType,/, 'The list is filtered by the corrected choice');
assert.match(picker, /linkedExerciseFilters\(library\.all, choice,\s*\{ muscleGroupOptions: exerciseMuscleGroupFilterOptions\(library\.mine\) \}\)/);
assert.match(picker, /\{equipmentOptions\.map\(/);
for (const [name, file] of [['browser', browser], ['picker', picker]]) {
  assert.doesNotMatch(file, /EXERCISE_EQUIPMENT/, `${name}: the equipment list is not the fixed one`);
  assert.doesNotMatch(file, /set(?:MuscleGroup|Equipment|MovementType)\(/, `${name}: a filter is never set past the link`);
}

console.log(`Linked exercise filters verified over ${paths} paths of the base.`);
