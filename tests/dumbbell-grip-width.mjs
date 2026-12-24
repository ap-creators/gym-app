// Issue #283: «Настройки выполнения» of «Жим гантелей сидя» offered «Ширина хвата». A dumbbell is held
// one in each hand: there is no width of the grip to choose, only its kind. The field came from the
// list of the exercise's muscle group, which did not look at what the exercise is done with.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { settingFieldsFor, doneWithDumbbells, isLegCurl, catalogVariationAxesOf } from '../src/lib/executionSettingFields.js';
import { describeSettings } from '../src/lib/exerciseConfiguration.js';
import { workoutScreen } from './workout-screen-source.mjs';

// Windows checkouts get CRLF: the matches below are written with \n.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const WIDTH = 'grip_width_setting';

// --- What counts as a dumbbell exercise: its equipment, and its name only when no equipment is known.
assert.equal(doneWithDumbbells({ equipment: 'Гантели' }), true);
assert.equal(doneWithDumbbells({ equipment: 'гантель', name: 'Пуловер' }), true);
assert.equal(doneWithDumbbells({ equipment: null, name: 'Жим гантелей сидя' }), true, 'a workout row that lost its exercise');
assert.equal(doneWithDumbbells({ equipment: '  ', name: 'Разведение гантелей лёжа' }), true);
assert.equal(doneWithDumbbells({ equipment: 'Штанга', name: 'Жим штанги лёжа' }), false);
assert.equal(doneWithDumbbells({ equipment: 'Штанга', name: 'Жим вместо гантелей' }), false, 'the equipment is said, the name is not asked');
assert.equal(doneWithDumbbells({ equipment: null, name: 'Подтягивания' }), false);
assert.equal(doneWithDumbbells(), false);

// --- The card from the screenshot: an exercise of the base before the rebuild («retired»), group «Плечи».
const press = { canonicalKey: 'seated_dumbbell_overhead_press', muscleGroup: 'Плечи', equipment: 'Гантели', name: 'Жим гантелей сидя', variationAxes: [] };
assert.equal(catalogVariationAxesOf(press), undefined, 'an old card has no catalog axes: its fields follow the muscle group');
assert.deepEqual(settingFieldsFor({ ...press, variationAxes: catalogVariationAxesOf(press) }),
  { machine: [], exercise: ['grip_type_setting', 'bench_angle_setting'] }, 'the kind of the grip and the bench stay, the width is gone');
// The same exercise with a barbell keeps the width.
assert.deepEqual(settingFieldsFor({ muscleGroup: 'Плечи', equipment: 'Штанга', name: 'Жим штанги сидя' }).exercise, [WIDTH, 'grip_type_setting', 'bench_angle_setting']);

// --- Every group whose list has a grip loses only the width, with dumbbells and without a machine.
for (const muscleGroup of ['Грудь', 'Плечи', 'Бицепс', 'Трицепс', 'Руки', 'Спина', 'Пресс', 'Всё тело', null]) {
  const usual = settingFieldsFor({ muscleGroup }).exercise;
  assert.ok(usual.includes(WIDTH), `${muscleGroup}: the list has the width for a bar`);
  for (const dumbbells of [{ equipment: 'Гантели' }, { name: 'Сгибание рук с гантелями' }]) {
    assert.deepEqual(settingFieldsFor({ muscleGroup, ...dumbbells }).exercise, usual.filter((field) => field !== WIDTH), `${muscleGroup}: only the width is taken away`);
  }
}
// Lists without a grip are the same with dumbbells (lunges, calf raises).
for (const muscleGroup of ['Ноги', 'Ягодицы', 'Икры']) {
  assert.deepEqual(settingFieldsFor({ muscleGroup, equipment: 'Гантели' }), settingFieldsFor({ muscleGroup }));
}
// A user's own exercise without axes is told the same way.
assert.ok(!settingFieldsFor({ muscleGroup: 'Грудь', equipment: 'Гантели', name: 'Мой жим', variationAxes: catalogVariationAxesOf({ owner_id: 'me', variation_axes: null }) }).exercise.includes(WIDTH));

// --- A leg curl with a dumbbell: it is held between the feet, so the card asks for no grip at all, and
// with nothing else to choose («Ноги ЗПБ» of the old base has only the grip) it has no settings line.
for (const name of ['Сгибания ног лёжа с гантелью (горизонтальная скамья)', 'Сгибания ног лёжа с гантелью (наклонная скамья)']) {
  assert.equal(isLegCurl({ name }), true, name);
  assert.deepEqual(settingFieldsFor({ muscleGroup: 'Ноги ЗПБ', equipment: 'Гантели', name }), { machine: [], exercise: [] }, name);
}
assert.equal(isLegCurl({ name: 'Сгибание ног лёжа с гантелью' }), true, 'told by the name alone');
// Other dumbbell exercises of the same group keep the kind of the grip; a curl of the arms is not one of the legs.
assert.deepEqual(settingFieldsFor({ muscleGroup: 'Ноги ЗПБ', equipment: 'Гантели', name: 'Румынская тяга с гантелями (стопы на полу), темп 3+1' }).exercise, ['grip_type_setting']);
assert.equal(isLegCurl({ name: 'Сгибание рук с гантелями стоя' }), false);
assert.equal(isLegCurl({ name: 'Попеременное сгибание рук с гантелями' }), false);
// The eight leg curls in a machine of the old base («Ноги ЗПБ», no catalog key) offered the width and the
// kind of a grip too. The roller is moved by the legs: no grip, with the machine's list or without it.
for (const name of [
  'Сгибания ног лёжа в тренажёре (колени на весу, носки внутрь)', 'Сгибания ног лёжа в тренажёре (колени на весу, стопы параллельно)',
  'Сгибания ног лёжа в тренажёре (колени прижаты, носки внутрь)', 'Сгибания ног лёжа в тренажёре (колени прижаты, стопы параллельно)',
  'Сгибания ног сидя (носки внутрь)', 'Сгибания ног сидя (носки развёрнуты в стороны)', 'Сгибания ног сидя (с супинацией)', 'Сгибания ног сидя (стопы параллельно)',
]) {
  assert.equal(isLegCurl({ name }), true, name);
  assert.deepEqual(settingFieldsFor({ muscleGroup: 'Ноги ЗПБ', equipment: 'Тренажёр', name }), { machine: [], exercise: [] }, name);
  assert.deepEqual(settingFieldsFor({ muscleGroup: 'Ноги ЗПБ', equipment: 'Тренажёр', name, onMachine: true }), { machine: ['seat_setting', 'back_setting'], exercise: [] }, `${name}: tied to a machine`);
}
// Only an exercise that is a leg curl: one that merely has the words later in its name keeps its list.
assert.equal(isLegCurl({ name: 'Планка на локтях со сгибанием ног' }), false);
assert.equal(isLegCurl({ name: 'Румынская тяга на одну ногу + Сгибания ног сидя (стопы параллельно)' }), false);
// Another machine exercise of that group keeps its grip.
assert.deepEqual(settingFieldsFor({ muscleGroup: 'Ноги ЗПБ', equipment: 'Тренажёр', name: 'Гиперэкстензия' }).exercise, [WIDTH, 'grip_type_setting']);
// A card without fields has no line and no sheet, in a workout and in the program editor.
assert.match(read('src/components/ExerciseConfigurationEditor.jsx'), /if\(equipmentStatus==='loading'\|\|!fields\.length\)return null;/);
assert.match(read('src/components/ProgramSupersetEditor.jsx'), /if \(!fields\.length\) return null;/);

// --- A width chosen before is no longer shown in the card, and is not written with new sets: the card
// keeps only the fields of its list. The history keeps what was recorded.
const fields = settingFieldsFor({ muscleGroup: 'Плечи', equipment: 'Гантели' }).exercise;
assert.deepEqual(describeSettings({ grip_width_setting: 'широкий', grip_type_setting: 'параллельный' }, fields), ['Параллельный хват']);
assert.deepEqual(describeSettings({ grip_width_setting: 'широкий' }, fields), []);

// --- A card of the rebuilt base takes its settings from the sheet's axes. None of them asks a dumbbell
// exercise for the width of its grip: neither an axis called so nor an option «узкий / широкий хват».
let dumbbellCards = 0;
for (const file of readdirSync('data/exercise-catalog').filter((name) => /^rebuilt-.*-from-sheet\.json$/.test(name))) {
  const sheet = JSON.parse(read(`data/exercise-catalog/${file}`));
  for (const exercise of sheet.exercises ?? sheet) {
    const axes = exercise.variation_axes ?? [];
    const withDumbbells = doneWithDumbbells({ equipment: [exercise.equipment, exercise.equipment_tag].filter(Boolean).join(' '), name: exercise.name })
      || /гантел/i.test(exercise.name);
    if (!withDumbbells) continue;
    dumbbellCards += 1;
    for (const axis of axes) {
      assert.doesNotMatch(axis.label, /ширин/i, `${exercise.canonical_key} «${exercise.name}»: axis «${axis.label}»`);
      for (const option of axis.options) {
        const label = typeof option === 'string' ? option : option.label;
        assert.doesNotMatch(label, /(узк|широк|средн)\S* хват/i, `${exercise.canonical_key} «${exercise.name}»: option «${label}»`);
      }
    }
    const resolved = settingFieldsFor({ canonicalKey: exercise.canonical_key, equipment: exercise.equipment, name: exercise.name, variationAxes: axes });
    assert.ok(!resolved.exercise.includes(WIDTH), `${exercise.canonical_key} «${exercise.name}»`);
  }
}
assert.ok(dumbbellCards >= 50, `the rebuilt sheets were read: ${dumbbellCards} dumbbell cards`);

// --- Both places that build the list say what the exercise is done with.
const workout = workoutScreen();
assert.equal(workout.split('variationAxes: catalogVariationAxesOf(exercise), equipment: exercise.equipment, name: exercise.name, exerciseId: exercise.linkedExerciseId })').length, 3,
  'the card line and the recorded settings of a workout use the same list');
assert.equal(workout.split('settingFieldsFor(').length, 3, 'no third list in the workout');
assert.equal(read('src/lib/workoutSessions.js').split('equipment: exercise?.equipment ?? null,').length, 3, 'both ways a workout is loaded carry the equipment');
const editor = read('src/components/ProgramSupersetEditor.jsx');
assert.match(editor, /variationAxes: catalogVariationAxesOf\(exercise\), equipment: exercise\.equipment, name: exercise\.name, exerciseId: exercise\.linkedExerciseId \?\? exercise\.id \}\);/);
assert.equal(editor.split('settingFieldsFor(').length, 2);
// A saved program reopened in the editor knows the equipment too, not only an exercise just picked.
const programs = read('src/lib/programs.js');
assert.match(programs, /\.select\('id, name, muscle_group, movement_type, difficulty, canonical_key, variation_axes, owner_id, equipment'\)/);
assert.match(programs, /variation_axes: exercise\.variation_axes,\n\s*\/\/[^\n]*\n\s*equipment: exercise\.equipment \?\? null,/);

console.log('dumbbell grip width: ok');
