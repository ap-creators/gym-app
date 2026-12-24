import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { amountCaption, amountFieldName, weightCaption, weightFieldName } from '../src/lib/setCaptions.js';
import { workoutPart } from './workout-screen-source.mjs';
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// The captions over the fields of a set, agreed with the owner (December 2026): always two fields,
// the weight on the left, the amount on the right, one short word each.
const pair = (exercise, unit) => [weightCaption(exercise, unit), amountCaption(exercise)];
const contract = (measurement_type, load_mode, extra = {}) => ({ ...extra, metricContract: { measurement_type, load_mode } });

// --- Exercises of the rebuilt base and the user's own: told by the equipment and the movement.
assert.deepEqual(pair({ equipment: 'Штанга' }), ['кг', 'повт.']);
assert.deepEqual(pair({ equipment: 'Гантели' }), ['кг', 'повт.'], 'one dumbbell or two is not known here');
assert.deepEqual(pair({}), ['кг', 'повт.']);
assert.deepEqual(pair({ equipment: 'Свой вес' }), ['доп. кг', 'повт.']);
assert.deepEqual(pair({ equipment: 'Турник' }), ['доп. кг', 'повт.']);
// The catalogue names some own-weight equipment in two words, and the base has rings, bars and stands (#206).
for (const equipment of ['Турник / пояс с весом', 'Турник / резиновая лента', 'Перекладина', 'Гимнастические кольца', 'Кольца / TRX', 'Упоры', 'Упоры / паралетсы', 'Стена / свой вес', 'Брусья, Пояс']) {
  assert.deepEqual(pair({ equipment }), ['доп. кг', 'повт.'], equipment);
}
assert.deepEqual(pair({ equipment: 'Скамья / платформа' }), ['кг', 'повт.']);
assert.deepEqual(pair({ equipment: 'Гравитрон' }), ['помощь, кг', 'повт.']);
assert.deepEqual(pair({ equipment: 'Свой вес', movementType: 'Удержание', canonicalKey: 'rebuild_legs_109' }), ['доп. кг', 'сек']);
assert.deepEqual(pair({ equipment: 'Свой вес', movementType: 'Выпад', canonicalKey: 'rebuild_legs_33' }), ['доп. кг', 'шаги']);

// --- Exercises with a measurement contract.
assert.deepEqual(pair(contract('weight_reps', 'barbell_total')), ['кг', 'повт.']);
assert.deepEqual(pair(contract('weight_reps', 'stack')), ['кг', 'повт.']);
assert.deepEqual(pair(contract('weight_reps', 'dumbbell_each')), ['кг/шт.', 'повт.']);
assert.deepEqual(pair(contract('weight_reps', 'kettlebell_each')), ['кг/шт.', 'повт.']);
assert.deepEqual(pair(contract('bodyweight_reps', 'bodyweight')), ['доп. кг', 'повт.']);
assert.deepEqual(pair(contract('assisted_reps', 'assistance')), ['помощь, кг', 'повт.']);
assert.deepEqual(pair(contract('duration', 'bodyweight')), ['доп. кг', 'сек']);
assert.deepEqual(pair(contract('carry', 'dumbbell_each')), ['кг/шт.', 'шаги']);
assert.deepEqual(pair(contract('weight_reps', 'dumbbell_each', { canonicalKey: 'walking_dumbbell_lunge' })), ['кг/шт.', 'шаги']);
assert.deepEqual(pair(contract('weight_reps', 'dumbbell_each'), 'lb'), ['lbs/шт.', 'повт.']);
assert.equal(weightCaption({ equipment: 'Гравитрон' }, 'lb'), 'помощь, lbs');

// --- The full names, for a screen reader and for the editor of a finished workout.
const names = (exercise, unit) => [weightFieldName(exercise, unit), amountFieldName(exercise)];
assert.deepEqual(names({ equipment: 'Штанга' }), ['Вес, кг', 'Повторы']);
assert.deepEqual(names({ equipment: 'Гравитрон' }, 'lb'), ['Помощь, lbs', 'Повторы']);
assert.deepEqual(names(contract('weight_reps', 'dumbbell_each')), ['Вес, кг/шт.', 'Повторы']);
assert.deepEqual(names(contract('duration', 'bodyweight')), ['Доп. вес, кг', 'Секунды']);
assert.deepEqual(names(contract('carry', 'dumbbell_each')), ['Вес, кг/шт.', 'Шаги']);
const row = workoutPart('SetRow.jsx');
assert.match(row, /aria-label=\{weightFieldName\(exercise,unit\)\}/);
assert.match(row, /aria-label=\{amountFieldName\(exercise\)\}/);
assert.match(read('src/components/CompletedWorkoutEditor.jsx'), /\{field === 'weight' \? weightFieldName\(exercise\) : amountFieldName\(exercise\)\}/);

// --- Short enough for half of a set row of a 320px phone, and never wrapped or cut.
const captions = ['кг', 'lb'].flatMap((unit) => ['Штанга', 'Свой вес', 'Гравитрон'].map((equipment) => weightCaption({ equipment }, unit)));
for (const caption of [...captions, 'lbs/шт.', 'повт.', 'шаги', 'сек']) assert.ok(caption.length <= 11, caption);
const sizes = read('src/control-sizes.css');
assert.match(sizes, /\.exercise-set-head span \{ white-space: nowrap; justify-self: center; \}/);
for (const path of ['src/workout-exercise-card.css', 'src/workout-session-active-v3.css', 'src/control-sizes.css']) {
  for (const [, selector, body] of read(path).matchAll(/([^{}]*set-head[^{}]*)\{([^}]*)\}/g)) assert.doesNotMatch(body, /ellipsis/, `${path}: ${selector.trim()}`);
}

// --- The plan names the amount as the running workout does.
assert.match(workoutPart('PlannedWorkout.jsx'), /plannedSetLabel\(set, exercise\)/);

// --- The screen and the database.
const sessions = read('src/lib/workoutSessions.js');
assert.equal(sessions.match(/equipment: exercise\?\.equipment \?\? null,/g).length, 2, 'a planned and an open workout both know the equipment');
assert.equal(sessions.match(/movementType: exercise\?\.movement_filter_type \?\? null,/g).length, 2);
assert.match(read('supabase/migrations/20261217150000_two_field_sets.sql'), /'when ''duration'' then allowed:=array\[''duration_seconds'',''weight''\]/);
assert.match(read('tests/ui/workout-mock-services.js'), /captions=1/);

console.log('Set captions: two fields, short names, weight first.');
