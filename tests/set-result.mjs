// Issue #206: one meaning of a set. Whatever format it is stored in, a result is two numbers and what they are;
// the tonnage, the records, the best set and the words on the screens all go by it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bestByKind, compareResults, estimatedMax, exerciseFromRow, exerciseMeaning, isRanked, readSet, resultKind, resultText, setTonnage, stepsWord } from '../src/lib/setResult.js';
import { completedWorkoutExerciseRows, isPersonalRecord, workingTonnage } from '../src/lib/completedWorkoutTonnage.js';
import { tonnageFromSetRows } from '../src/lib/completedWorkoutFacts.js';
import { buildHistoryRows, historyCaption } from '../src/lib/exerciseHistoryTable.js';
import { previousLegacyValues } from '../src/lib/previousWorkoutHints.js';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const columns = (weight, reps, more = {}) => ({ setType: 'working', completed: true, weight: String(weight), reps: String(reps), resultV2: null, ...more });
const v2 = (measurement_type, load_mode, values, more = {}) => ({ setType: 'working', completed: true, weight: '', reps: '', resultV2: { measurement_type, load_mode, completed: true, ...values }, ...more });
const barbell = { equipment: 'Штанга' };
const pullUps = { equipment: 'Турник, Пояс' };
const gravitron = { equipment: 'Гравитрон' };
const hang = { equipment: 'Турник', movementType: 'Удержание' };
const lunges = { equipment: 'Свой вес', canonicalKey: 'rebuild_legs_33' };

// --- What is recorded → its kind, its words, its tonnage. The first of a pair is the columns, the second results v2.
const kinds = [
  [columns(60, 10), barbell, 'lifted:reps', '60 кг × 10', 600],
  [v2('weight_reps', 'barbell_total', { weight: 60, reps: 10 }), null, 'lifted:reps', '60 кг × 10', 600],
  [v2('weight_reps', 'dumbbell_each', { weight: 12.5, reps: 8 }), null, 'lifted:reps', '12.5 кг / снаряд × 8', 100],
  [columns(10, 8), pullUps, 'added:reps', '+10 кг × 8', 80],
  [v2('bodyweight_reps', 'bodyweight', { weight: 10, reps: 8 }), null, 'added:reps', '+10 кг × 8', 80],
  [columns('', 12), pullUps, 'added:reps', '12 повт.', 0],
  [columns(0, 12), pullUps, 'added:reps', '12 повт.', 0],
  [v2('bodyweight_reps', 'bodyweight', { reps: 12 }), null, 'added:reps', '12 повт.', 0],
  [columns(20, 8), gravitron, 'assistance:reps', 'помощь 20 кг × 8', 0],
  [v2('assisted_reps', 'assistance', { assistance_weight: 20, reps: 8 }), null, 'assistance:reps', 'помощь 20 кг × 8', 0],
  [columns('', 45), hang, 'added:seconds', '45 сек', 0],
  [columns(10, 45), hang, 'added:seconds', '+10 кг × 45 сек', 0],
  [v2('duration', 'bodyweight', { duration_seconds: 45 }), null, 'added:seconds', '45 сек', 0],
  [columns(10, 24), lunges, 'lifted:steps', '10 кг × 24 шага', 240],
  [columns('', 24), lunges, 'lifted:steps', '24 шага', 0],
  [v2('carry', 'dumbbell_each', { weight: 24, reps: 30 }), null, 'lifted:steps', '24 кг / снаряд × 30 шагов', 720],
  // Walking is told by the exercise also when the row says repetitions.
  [v2('weight_reps', 'dumbbell_each', { weight: 8, reps: 21 }), { canonicalKey: 'walking_dumbbell_lunge' }, 'lifted:steps', '8 кг / снаряд × 21 шаг', 168],
];
for (const [set, exercise, kind, text, tonnage] of kinds) {
  const result = readSet(set, exercise);
  assert.deepEqual([resultKind(result), resultText(result), setTonnage(result)], [kind, text, tonnage]);
  assert.equal(setTonnage(readSet({ ...set, setType: 'warmup' }, exercise)), 0, `${text}: a warm-up`);
  assert.equal(setTonnage(readSet({ ...set, completed: false }, exercise)), 0, `${text}: not ticked`);
  assert.equal(isRanked(readSet({ ...set, completed: false }, exercise)), false);
  assert.equal(isRanked(readSet({ ...set, setType: 'warmup' }, exercise)), false);
  assert.equal(estimatedMax(result) > 0, kind === 'lifted:reps', `${text}: e1RM is of a lifted weight by repetitions only`);
  if (set.resultV2) assert.equal(setTonnage(readSet({ ...set, resultV2: { ...set.resultV2, completed: false } }, exercise)), 0);
}
assert.equal(workingTonnage(kinds.map(([set, exercise], id) => ({ id, ...exercise, sets: [set] }))), kinds.reduce((sum, row) => sum + row[4], 0));
// Outside the two numbers: cardio, and a carry by distance or time. Told as before, in no total and no record.
for (const [set, text] of [
  [v2('cardio', 'none', { duration_seconds: 240, distance_meters: 1000 }), '240 с · 1000 м'],
  [v2('carry', 'dumbbell_each', { weight: 24, distance_meters: 40 }), '24 кг / снаряд · 40 м'],
]) {
  const result = readSet(set);
  assert.deepEqual([resultKind(result), resultText(result), setTonnage(result), isRanked(result), compareResults(result, result)], [null, text, 0, false, null]);
}
// A contract of the card is asked before its equipment; numbers that are not numbers are empty.
assert.equal(resultKind(readSet(columns(20, 8), { equipment: 'Гантели', metricContract: { measurement_type: 'assisted_reps', load_mode: 'assistance' } })), 'assistance:reps');
assert.deepEqual([readSet(columns('', 'x')).weight, readSet(columns('', 'x')).amount], [null, null]);
assert.equal(resultText(readSet(columns('', ''))), '');
assert.equal(resultText(readSet(columns(40, 8)), 'lb'), '88.18 lbs × 8');
assert.deepEqual([1, 2, 5, 11, 12, 21, 24, 111].map(stepsWord), ['шаг', 'шага', 'шагов', 'шагов', 'шагов', 'шаг', 'шага', 'шагов']);

// --- Records: better, equal, worse of every kind.
const better = (a, b, exercise, why) => {
  const [first, second] = [readSet(columns(...a), exercise), readSet(columns(...b), exercise)];
  assert.deepEqual([compareResults(first, second), compareResults(second, first)], [1, -1], why);
};
better([60, 12], [62.5, 8], barbell, 'weight × (1 + reps / 30), as before');
better([10, 3], [5, 12], pullUps, 'the bigger addition');
better([10, 9], [10, 8], pullUps, 'the same addition, more repetitions');
better(['', 13], ['', 12], pullUps, 'own weight: more repetitions');
better([15, 5], [20, 12], gravitron, 'less help');
better([20, 9], [20, 8], gravitron, 'the same help, more repetitions');
better([0, 1], [5, 12], gravitron, 'no help at all');
better(['', 60], [10, 45], hang, 'held longer');
better([10, 45], [5, 45], hang, 'the same time, a heavier weight');
better([12, 10], [10, 40], lunges, 'heavier');
better([10, 26], [10, 24], lunges, 'the same weight, more steps');
assert.equal(compareResults(readSet(columns(20, 8), gravitron), readSet(columns(20, 8), gravitron)), 0);
assert.equal(compareResults(readSet(columns(20, 8), gravitron), readSet(columns(20, 8), barbell)), null, 'other kinds are never compared');
assert.equal(compareResults(readSet(columns(10, 8), pullUps), readSet(v2('bodyweight_reps', 'bodyweight', { weight: 10, reps: 7 }))), 1, 'both formats are');
assert.equal(isRanked(readSet(columns('', 8), gravitron)), false, 'the help is not written down: not known to be none');
assert.equal(isRanked(readSet(columns('', 8), barbell)), false, 'a lift without a weight has no record, as before');

const best = (set, exercise) => completedWorkoutExerciseRows([{ id: 'a', ...exercise, sets: [set].flat() }])[0].best;
const bests = (sets, exercise) => [...bestByKind(sets.map((set) => readSet(set, exercise)))].map(([kind, result]) => ({ kind, result }));
assert.equal(isPersonalRecord(best(columns(20, 8), gravitron), []), true, 'the first result of a kind');
assert.equal(isPersonalRecord(best(columns(25, 12), gravitron), bests([columns(20, 8)], gravitron)), false, 'more help is not a record');
assert.equal(isPersonalRecord(best(columns(15, 6), gravitron), bests([columns(20, 8), columns(18, 8)], gravitron)), true);
assert.equal(isPersonalRecord(best(columns(20, 8), gravitron), bests([columns(20, 8)], gravitron)), false, 'the same again');
assert.equal(isPersonalRecord(best(columns(20, 8, { completed: false }), gravitron), []), false, 'not ticked');
assert.equal(isPersonalRecord(best(v2('cardio', 'none', { duration_seconds: 900 })), []), false);

// --- The completed workout names the best set of the kind.
const row = (exercise, ...sets) => completedWorkoutExerciseRows([{ id: 'a', ...exercise, sets }])[0].summary;
assert.equal(row(gravitron, columns(30, 10), columns(20, 8), columns(25, 9)), 'помощь 20 кг × 8');
assert.equal(row(hang, columns('', 60), columns('', 45)), '60 сек');
assert.equal(row(gravitron, columns(20, 8, { completed: false })), 'помощь 20 кг × 8 (не отмечен)');
assert.equal(row(pullUps, columns('', 8, { setType: 'warmup' })), 'Разминка: 8 повт.');
assert.equal(row(hang, columns('', 45, { completed: false })), '—', 'planned numbers alone are no result');

// --- «История»: the cells, what they are called and what grew.
const table = (exercise, ...workouts) => buildHistoryRows(workouts.map((sets, id) => ({ id, date: null, sets: [sets].flat().map((set, at) => ({ ...set, id: at, result: readSet(set, exercise) })) })));
const cells = (rows) => rows.map((item) => item.cells.map((cell) => `${cell.value} ${cell.detail}${cell.grew ? ' ↑' : ''}`.trim()).join(' | '));
for (const [exercise, now, before, shown, caption] of [
  [barbell, columns(60, 10), columns(55, 10), ['60 × 10 ↑', '55 × 10'], 'Рабочие подходы · вес, кг × повторы'],
  [gravitron, columns(15, 8), columns(20, 8), ['−15 × 8 ↑', '−20 × 8'], 'Рабочие подходы · помощь, кг × повторы'],
  [pullUps, columns(10, 8), columns(5, 12), ['+10 × 8 ↑', '+5 × 12'], 'Рабочие подходы · доп. вес, кг × повторы'],
  [hang, columns('', 60), columns('', 45), ['60 сек ↑', '45 сек'], 'Рабочие подходы'],
  [lunges, columns(10, 24), columns(10, 22), ['10 × 24 ↑', '10 × 22'], 'Рабочие подходы · вес, кг × шаги'],
]) {
  const rows = table(exercise, now, before);
  assert.deepEqual([cells(rows), historyCaption(rows)], [shown, caption]);
}
// The grey seconds of an old card stand in the one amount field of its new card.
assert.deepEqual(previousLegacyValues({ ...v2('duration', 'bodyweight', { duration_seconds: 45 }), fromPredecessor: true }), { weight: '', reps: '45' });

// --- Rows of the database.
const card = (id, equipment, movement_filter_type = null, canonical_key = null) => ({ id, exercises: { equipment, movement_filter_type, canonical_key, measurement_type: null, load_mode: null } });
const stored = (workout_session_exercise_id, weight, reps) => ({ workout_session_exercise_id, set_type: 'working', completed: true, weight, reps, result_v2: null });
const homeSets = [stored('b', 60, 10), stored('g', 20, 8), stored('h', 5, 45), stored('w', 10, 24)];
assert.equal(tonnageFromSetRows(homeSets, [card('b', 'Штанга'), card('g', 'Гравитрон'), card('h', 'Турник', 'Удержание'), card('w', 'Свой вес', 'Выпад', 'rebuild_legs_33')]), 840, '«Главная» counts as the result screen');
const unnamed = exerciseFromRow({ equipment: null, measurement_type: null });
assert.equal(exerciseMeaning(unnamed, gravitron), gravitron, 'an old card that does not say its kind is read as its new one');
assert.equal(exerciseMeaning(barbell, gravitron), barbell);

// --- Every request behind a reader asks for what tells the kinds.
for (const file of ['src/lib/statistics.js', 'src/lib/workoutSessions.js', 'src/components/HomeScreen.jsx']) assert.match(read(file), /\$\{EXERCISE_KIND_COLUMNS\}/, file);
assert.match(read('src/components/workout-session/CompletedWorkout.jsx'), /getExerciseHistorySummary\(row\.exercise\.exerciseId, entry\.session\.id, row\.exercise\)/);
assert.match(read('src/components/workout-session/ActiveWorkout.jsx'), /getExerciseHistorySummary\(exercise\.exerciseId, session\.id, exercise\)/);
assert.match(read('src/lib/setCaptions.js'), /import \{ amountKindOf, isPerImplement, weightKindOf \} from '\.\/setResult\.js';/, 'the captions and the reader share the rules');

console.log('One meaning of a set: kinds, tonnage, records and words for both formats.');
