// Issue #283: the cards of the base before the rebuild take their execution settings from the list of
// their muscle group, so 274 of the 524 offered a setting that does not apply to the exercise (a grip
// for a plank, a bench for a standing curl). The owner was shown every card and asked to take them all
// away; `src/lib/retiredSettingExclusions.js` lists the cards by id with the settings each loses.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settingFieldsFor, machineSettingFields } from '../src/lib/executionSettingFields.js';
import { RETIRED_SETTING_EXCLUSIONS, droppedSettingsOf } from '../src/lib/retiredSettingExclusions.js';
import { catalogDrafts } from '../data/exercise-catalog/index.mjs';
import { muscleGroups } from '../data/exercise-catalog/dictionaries.mjs';
import { workoutScreen } from './workout-screen-source.mjs';

// Windows checkouts get CRLF: the matches below are written with \n.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const W = 'grip_width_setting', K = 'grip_type_setting', B = 'bench_angle_setting', S = 'stance_width_setting', T = 'toes_direction_setting', H = 'heels_setting';

// --- The old cards as the live base has them: the snapshot of 2026-12-17 gives the ids and the names,
// the two sources of the old base give the muscle group, the equipment and the catalog key.
const snapshot = JSON.parse(read('tests/fixtures/exercise-predecessors-catalog.json'));
const idOf = new Map(Object.entries(snapshot.retired).map(([id, name]) => [name, id]));
const EQUIPMENT = { dumbbell: 'Гантели', barbell: 'Штанга', ez_bar: 'Штанга', kettlebell: 'Гири', bodyweight: 'Свой вес', pull_up_bar: 'Турник' };
const draftNames = new Set(catalogDrafts.map((draft) => draft.name_ru));
const cards = new Map();
for (const row of JSON.parse(read('docs/exercise-catalog-v2/legacy-shared-catalog.json'))) {
  const name = snapshot.retired[row.id];
  if (name && !draftNames.has(name)) cards.set(row.id, { name, muscleGroup: row.muscle_group, equipment: row.equipment, canonicalKey: null, onMachine: false });
}
for (const draft of catalogDrafts) {
  const id = idOf.get(draft.name_ru);
  if (id) cards.set(id, { name: draft.name_ru, muscleGroup: muscleGroups[draft.muscle_group_code], equipment: EQUIPMENT[draft.equipment_code] ?? 'Тренажёр', canonicalKey: draft.canonical_key, onMachine: Boolean(machineSettingFields[draft.canonical_key]) });
}
assert.equal(cards.size, 524, 'every old card of the live base is known');

// --- The list is the one the owner approved: 274 cards, each an old card, none of the rebuilt base.
const listed = Object.keys(RETIRED_SETTING_EXCLUSIONS);
assert.equal(listed.length, 274);
for (const id of listed) {
  assert.ok(cards.has(id), `${id} is an old card of the live base`);
  assert.ok(!(id in snapshot.current), `${id} is not a card of the rebuilt base`);
}
// Every dropped setting is one the card's list had, so no line of the file is dead; and nothing is
// dropped twice by another rule (the dumbbells' width and the leg curls' grip are gone before the list).
const before = (card) => settingFieldsFor(card);
const after = (id) => settingFieldsFor({ ...cards.get(id), exerciseId: id });
let emptied = 0;
for (const id of listed) {
  const card = cards.get(id), had = before(card).exercise, dropped = droppedSettingsOf(id);
  assert.ok(dropped.length > 0 && new Set(dropped).size === dropped.length, card.name);
  for (const field of dropped) assert.ok(had.includes(field), `«${card.name}» had ${field} to lose`);
  const now = after(id);
  assert.deepEqual(now.exercise, had.filter((field) => !dropped.includes(field)), card.name);
  assert.deepEqual(now.machine, before(card).machine, `«${card.name}»: the machine's own characteristics stay`);
  if (!now.exercise.length) emptied += 1;
}
assert.equal(emptied, 113, 'cards left without a «как выполняю» line');

// --- By name, what the owner saw in the list.
const fieldsOf = (name) => { const id = idOf.get(name); assert.ok(id, name); return after(id).exercise; };
const hadOf = (name) => before(cards.get(idOf.get(name))).exercise;
// Abs and core: the hands hold nothing.
assert.deepEqual(hadOf('Планка на прямых руках'), [W, K]);
assert.deepEqual(fieldsOf('Планка на прямых руках'), []);
assert.deepEqual(fieldsOf('Скручивания лёжа на полу'), []);
// Legs of the groups the lists do not know: only the grip was offered.
assert.deepEqual(fieldsOf('Разгибания ног сидя (стопы параллельно)'), []);
assert.deepEqual(fieldsOf('Жим одной ногой (верх платформы, носок ровно)'), []);
assert.deepEqual(fieldsOf('Велосипед'), []);
// Standing or at a cable: no bench, the grip stays.
assert.deepEqual(hadOf('Сгибание рук со штангой стоя'), [W, K, B]);
assert.deepEqual(fieldsOf('Сгибание рук со штангой стоя'), [W, K]);
assert.deepEqual(fieldsOf('Жим штанги стоя'), [W, K]);
assert.deepEqual(fieldsOf('Подъём гантелей перед собой стоя'), [K], 'dumbbells had lost the width already');
// One arm, a rope: no width of a grip.
assert.deepEqual(fieldsOf('Тяга верхнего блока в 1 руку, с супинацией'), [K]);
assert.deepEqual(fieldsOf('Пуловер в кроссовере (канатная рукоять)'), [K]);
// Push-ups: the palms are on the floor, no bench.
assert.deepEqual(fieldsOf('Отжимания от пола'), [W]);
// A leg moved aside, one leg, lunges: no width of a stance.
assert.deepEqual(fieldsOf('Отведение ноги назад в кроссовере'), [T]);
assert.deepEqual(fieldsOf('Ягодичный мост на одной ноге'), [T]);
assert.deepEqual(hadOf('Выпады с собственным весом'), [S, T, H]);
assert.deepEqual(fieldsOf('Выпады с собственным весом'), [T]);
assert.deepEqual(fieldsOf('Бёрпи с отжиманием'), []);
// Cards she did not see in the list keep theirs.
for (const [name, expected] of [
  ['Жим штанги лёжа', [W, K, B]], ['Подтягивания прямым хватом', [W, K]], ['Приседания со штангой на спине', [S, T, H]],
  ['Жим гантелей сидя', [K, B]], ['Ягодичный мост со штангой', [S, T]], ['Подъём коленей в висе', [W, K]],
]) {
  assert.deepEqual(droppedSettingsOf(idOf.get(name)), [], name);
  assert.deepEqual(fieldsOf(name), expected, name);
}

// --- Only an old card, told by its id: nothing else changes.
assert.deepEqual(droppedSettingsOf(null), []);
assert.deepEqual(droppedSettingsOf(undefined), []);
assert.deepEqual(droppedSettingsOf('my-own-plank'), []);
// A user's own exercise with the same name and group keeps the list of its group.
assert.deepEqual(settingFieldsFor({ muscleGroup: 'Кор', name: 'Планка на прямых руках', exerciseId: 'my-own-plank' }).exercise, [W, K]);
assert.deepEqual(settingFieldsFor({ muscleGroup: 'Кор', name: 'Планка на прямых руках' }).exercise, [W, K]);
// A card of the rebuilt base takes its settings from the sheet's axes whatever its id.
const plank = idOf.get('Планка на прямых руках');
const axes = [{ label: 'Ширина хвата', options: ['узкий', 'широкий'] }];
assert.deepEqual(settingFieldsFor({ muscleGroup: 'Кор', exerciseId: plank, variationAxes: axes }).exercise, [W]);
Object.keys(snapshot.current).forEach((id) => assert.deepEqual(droppedSettingsOf(id), []));

// --- Both screens name the exercise: the catalog id of the workout's row and of the program's exercise.
const workout = workoutScreen();
assert.equal(workout.split('name: exercise.name, exerciseId: exercise.linkedExerciseId })').length, 3, 'the card line and the recorded settings of a workout');
assert.match(read('src/components/ProgramSupersetEditor.jsx'), /name: exercise\.name, exerciseId: exercise\.linkedExerciseId \?\? exercise\.id \}\);/);
assert.equal(read('src/lib/workoutSessions.js').split('linkedExerciseId: row.exercise_id ?? null,').length, 3, 'both ways a workout is loaded carry the catalog id');

console.log('retired setting exclusions: ok');
