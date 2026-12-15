import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(file, 'utf8');
const back = JSON.parse(read('data/exercise-catalog/rebuilt-back-from-sheet.json'));
const legs = JSON.parse(read('data/exercise-catalog/rebuilt-legs-from-sheet.json'));
const chest = JSON.parse(read('data/exercise-catalog/rebuilt-chest-from-sheet.json'));
const arms = JSON.parse(read('data/exercise-catalog/rebuilt-arms-from-sheet.json'));
const shoulders = JSON.parse(read('data/exercise-catalog/rebuilt-shoulders-from-sheet.json'));
const sql = read('data/exercise-catalog/rebuild-back-upsert.sql');
const lib = read('src/lib/exerciseLibrary.js');
const techniqueSource = read('src/lib/exerciseVariationSelection.js');

const {
  defaultVariationSelection,
  variationPresentation,
  exerciseTechniqueText,
  isRebuiltTechniqueExercise,
} = await import('../src/lib/exerciseVariationSelection.js');

assert.equal(back.source_sheet, 'Упражнения (Спина) список');
assert.equal(back.source_sheet_gid, 1843021862);
assert.equal(back.imported_count, 57);
assert.equal(back.exercises.length, 57);
assert.equal(back.description_source_columns, 'K');
assert.equal(back.variation_technique_source_columns, 'L:S; T:AA');
assert.equal(back.variation_technique_count, 121);
assert.equal(back.complete_variation_technique_count, 103);
assert.equal(back.missing_variation_technique_count, 18);
assert.equal(back.missing_variation_techniques.length, 18);
assert.equal(new Set(back.exercises.map(x => x.source_row)).size, 57);
assert.equal(new Set(back.exercises.map(x => x.name.toLocaleLowerCase('ru'))).size, 57);
assert.equal(back.exercises.reduce((n, item) => n + item.variation_axes.length, 0), 56);
assert.equal(back.exercises.reduce((n, item) =>
  n + item.variation_axes.reduce((m, axis) => m + axis.options.length, 0), 0), 121);
assert.equal(back.exercises[0].name, 'Подтягивания на перекладине прямым хватом');
assert.equal(back.exercises.at(-1).name, 'Обратная гиперэкстензия («лягушка»)');
assert.match(lib, /'Упражнения \(Спина\) список'/);
for (const tag of ['Широчайшие', 'Большая круглая', 'Разгибатели спины', 'Поднимающая лопатку']) {
  assert(lib.includes(tag), `${tag} must be a filter and custom exercise choice`);
}
assert.match(techniqueSource, /'Упражнения \(Спина\) список'/);
assert.match(sql, /on conflict\(canonical_key\) do update/);
assert.doesNotMatch(sql, /delete from public\.exercises|truncate|cascade/i);

let fullCount = 0;
let missingCount = 0;
for (const exercise of back.exercises) {
  assert(exercise.name && exercise.description.startsWith('1. '));
  assert(exercise.equipment_tag && exercise.movement_filter_type);
  assert(exercise.muscle_tags.length >= 1 && exercise.muscle_tags.length <= 3);
  assert(exercise.variation_axes.length <= 3);
  const entry = { ...exercise, source_sheet: back.source_sheet, technique: exercise.description };
  assert(isRebuiltTechniqueExercise(entry));
  const initial = defaultVariationSelection(entry);
  if (!exercise.variation_axes.length) {
    assert.equal(exerciseTechniqueText(entry, variationPresentation(entry, initial)), exercise.description);
  }
  for (let i = 0; i < exercise.variation_axes.length; i++) {
    for (const option of exercise.variation_axes[i].options) {
      const selected = [...initial];
      selected[i] = option.label;
      const actual = exerciseTechniqueText(entry, variationPresentation(entry, selected), i);
      if (option.technique_full) {
        fullCount++;
        assert(option.technique_full.startsWith('1. '));
        assert.equal(actual, option.technique_full,
          `${exercise.name}: ${exercise.variation_axes[i].label} — ${option.label}`);
      } else {
        missingCount++;
        assert.equal(actual, exercise.description,
          `Missing individual technique must fall back to source K: ${exercise.name}`);
      }
      assert(!actual.includes('Изменение техники:'));
    }
  }
}
assert.equal(fullCount, 103);
assert.equal(missingCount, 18);

const all = [legs, chest, arms, shoulders, back].flatMap(snapshot => snapshot.exercises);
assert.equal(all.length, 345);
assert.equal(new Set(all.map(exercise => exercise.canonical_key)).size, 345);
const byName = new Map();
for (const exercise of all) {
  const name = exercise.name.toLocaleLowerCase('ru');
  byName.set(name, (byName.get(name) || 0) + 1);
}
assert.equal(byName.size, 343);
const repeated = [...byName.entries()].filter(([, count]) => count > 1).map(([name]) => name).sort();
assert.deepEqual(repeated, [
  'гиперэкстензия в горизонтальном тренажёре',
  'обратная гиперэкстензия («лягушка»)',
].sort());
assert.equal(legs.exercises.find(item => item.canonical_key === 'rebuild_legs_53').name,
  'Становая тяга классическая', 'Renamed exercise retains its stable canonical key');

console.log('Back catalog: 57 exercises, 121 options, 103 full techniques, 18 source gaps. Five-sheet catalog: 345 cards.');
