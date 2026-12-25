// Issue #206: one meaning of a set. A result is two numbers, the exercise tells what they are; the tonnage, the
// records, the best set and the words on the screens all go by it.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { bestByKind, compareResults, estimatedMax, exerciseFromRow, exerciseMeaning, isRanked, readSet, resultKind, resultText, setTonnage, stepsWord } from '../src/lib/setResult.js';
import { completedWorkoutExerciseRows, isPersonalRecord, workingTonnage } from '../src/lib/completedWorkoutTonnage.js';
import { tonnageFromSetRows } from '../src/lib/completedWorkoutFacts.js';
import { buildHistoryRows, historyCaption } from '../src/lib/exerciseHistoryTable.js';
import { previousValues } from '../src/lib/previousWorkoutHints.js';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const columns = (weight, reps, more = {}) => ({ setType: 'working', completed: true, weight: String(weight), reps: String(reps), ...more });
const contract = (measurement_type, load_mode, canonicalKey = null) => ({ canonicalKey, metricContract: { measurement_type, load_mode } });
const barbell = { equipment: 'Штанга' };
const pullUps = { equipment: 'Турник, Пояс' };
const gravitron = { equipment: 'Гравитрон' };
const hang = { equipment: 'Турник', movementType: 'Удержание' };
const lunges = { equipment: 'Свой вес', canonicalKey: 'rebuild_legs_33' };

// --- What is recorded → its kind, its words, its tonnage. The second of a pair is a card of the old base, told by its contract.
const kinds = [
  [columns(60, 10), barbell, 'lifted:reps', '60 кг × 10', 600],
  [columns(60, 10), contract('weight_reps', 'barbell_total'), 'lifted:reps', '60 кг × 10', 600],
  [columns(12.5, 8), contract('weight_reps', 'dumbbell_each'), 'lifted:reps', '12.5 кг / снаряд × 8', 100],
  [columns(10, 8), pullUps, 'added:reps', '+10 кг × 8', 80],
  [columns(10, 8), contract('bodyweight_reps', 'bodyweight'), 'added:reps', '+10 кг × 8', 80],
  [columns('', 12), pullUps, 'added:reps', '12 повт.', 0],
  [columns(0, 12), pullUps, 'added:reps', '12 повт.', 0],
  [columns('', 12), contract('bodyweight_reps', 'bodyweight'), 'added:reps', '12 повт.', 0],
  [columns(20, 8), gravitron, 'assistance:reps', 'помощь 20 кг × 8', 0],
  [columns(20, 8), contract('assisted_reps', 'assistance'), 'assistance:reps', 'помощь 20 кг × 8', 0],
  [columns('', 45), hang, 'added:seconds', '45 сек', 0],
  [columns(10, 45), hang, 'added:seconds', '+10 кг × 45 сек', 0],
  [columns('', 45), contract('duration', 'bodyweight'), 'added:seconds', '45 сек', 0],
  [columns(10, 24), lunges, 'lifted:steps', '10 кг × 24 шага', 240],
  [columns('', 24), lunges, 'lifted:steps', '24 шага', 0],
  [columns(24, 30), contract('carry', 'dumbbell_each'), 'lifted:steps', '24 кг / снаряд × 30 шагов', 720],
  // Walking is told by the exercise also when its contract says repetitions.
  [columns(8, 21), contract('weight_reps', 'dumbbell_each', 'walking_dumbbell_lunge'), 'lifted:steps', '8 кг / снаряд × 21 шаг', 168],
];
for (const [set, exercise, kind, text, tonnage] of kinds) {
  const result = readSet(set, exercise);
  assert.deepEqual([resultKind(result), resultText(result), setTonnage(result)], [kind, text, tonnage]);
  assert.equal(setTonnage(readSet({ ...set, setType: 'warmup' }, exercise)), 0, `${text}: a warm-up`);
  assert.equal(setTonnage(readSet({ ...set, completed: false }, exercise)), 0, `${text}: not ticked`);
  assert.equal(isRanked(readSet({ ...set, completed: false }, exercise)), false);
  assert.equal(isRanked(readSet({ ...set, setType: 'warmup' }, exercise)), false);
  assert.equal(estimatedMax(result) > 0, kind === 'lifted:reps', `${text}: e1RM is of a lifted weight by repetitions only`);
}
assert.equal(workingTonnage(kinds.map(([set, exercise], id) => ({ id, ...exercise, sets: [set] }))), kinds.reduce((sum, row) => sum + row[4], 0));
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
assert.equal(compareResults(readSet(columns(10, 8), pullUps), readSet(columns(10, 7), contract('bodyweight_reps', 'bodyweight'))), 1, 'an old card and a new one of the same kind are');
assert.equal(isRanked(readSet(columns('', 8), gravitron)), false, 'the help is not written down: not known to be none');
assert.equal(isRanked(readSet(columns('', 8), barbell)), false, 'a lift without a weight has no record, as before');

const best = (set, exercise) => completedWorkoutExerciseRows([{ id: 'a', ...exercise, sets: [set].flat() }])[0].best;
const bests = (sets, exercise) => [...bestByKind(sets.map((set) => readSet(set, exercise)))].map(([kind, result]) => ({ kind, result }));
assert.equal(isPersonalRecord(best(columns(20, 8), gravitron), []), true, 'the first result of a kind');
assert.equal(isPersonalRecord(best(columns(25, 12), gravitron), bests([columns(20, 8)], gravitron)), false, 'more help is not a record');
assert.equal(isPersonalRecord(best(columns(15, 6), gravitron), bests([columns(20, 8), columns(18, 8)], gravitron)), true);
assert.equal(isPersonalRecord(best(columns(20, 8), gravitron), bests([columns(20, 8)], gravitron)), false, 'the same again');
assert.equal(isPersonalRecord(best(columns(20, 8, { completed: false }), gravitron), []), false, 'not ticked');

// --- The completed workout names the best set of the kind.
const row = (exercise, ...sets) => completedWorkoutExerciseRows([{ id: 'a', ...exercise, sets }])[0].summary;
assert.equal(row(gravitron, columns(30, 10), columns(20, 8), columns(25, 9)), 'помощь 20 кг × 8');
assert.equal(row(hang, columns('', 60), columns('', 45)), '60 сек');
assert.equal(row(gravitron, columns(20, 8, { completed: false })), 'помощь 20 кг × 8 (не отмечен)');
assert.equal(row(pullUps, columns('', 8, { setType: 'warmup' })), 'Разминка: 8 повт.');
assert.equal(row(hang, columns('', 45, { completed: false, plannedReps: 45 })), '—', 'planned numbers alone are no result');
assert.equal(row(hang, columns('', 40, { completed: false, plannedReps: 45 })), '40 сек (не отмечен)', 'own weight needs no other number');
assert.equal(row(barbell, columns('', 8, { completed: false, plannedReps: 10 })), '—', 'a lift does');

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
assert.deepEqual(previousValues({ ...columns('', 45), fromPredecessor: true }), { weight: '', reps: '45' });

// --- Rows of the database.
const card = (id, equipment, movement_filter_type = null, canonical_key = null) => ({ id, exercises: { equipment, movement_filter_type, canonical_key, measurement_type: null, load_mode: null } });
const stored = (workout_session_exercise_id, weight, reps) => ({ workout_session_exercise_id, set_type: 'working', completed: true, weight, reps });
const homeSets = [stored('b', 60, 10), stored('g', 20, 8), stored('h', 5, 45), stored('w', 10, 24)];
assert.equal(tonnageFromSetRows(homeSets, [card('b', 'Штанга'), card('g', 'Гравитрон'), card('h', 'Турник', 'Удержание'), card('w', 'Свой вес', 'Выпад', 'rebuild_legs_33')]), 840, '«Главная» counts as the result screen');
const unnamed = exerciseFromRow({ equipment: null, measurement_type: null });
assert.equal(exerciseMeaning(unnamed, gravitron), gravitron, 'an old card that does not say its kind is read as its new one');
assert.equal(exerciseMeaning(barbell, gravitron), barbell);

// --- Every request behind a reader asks for what tells the kinds.
for (const file of ['src/lib/statistics.js', 'src/lib/workoutSessions.js', 'src/components/HomeScreen.jsx']) assert.match(read(file), /\$\{EXERCISE_KIND_COLUMNS\}/, file);
assert.match(read('src/components/workout-session/CompletedWorkout.jsx'), /getExerciseHistorySummary\(row\.exercise\.exerciseId, entry\.session\.id, row\.exercise, movementExerciseIds\(row\.exercise\.exerciseId\)\.slice\(1\)\)/);
assert.match(read('src/components/workout-session/ActiveWorkout.jsx'), /getExerciseHistorySummary\(exercise\.exerciseId, session\.id, exercise\)/);
assert.match(read('src/lib/setCaptions.js'), /import \{ amountKindOf, isPerImplement, weightKindOf \} from '\.\/setResult\.js';/, 'the captions and the reader share the rules');

// --- One format: no other one is read or written, and nothing switches it on (#206).
const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]));
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '');
for (const file of sources('src').filter((name) => /\.(jsx?|css)$/.test(name))) assert.doesNotMatch(code(read(file)), /result_v2|resultV2|result-set-v2|EXERCISE_RESULTS_V2/, file);
for (const file of ['.github/workflows/pages.yml', '.env.example', 'tests/smoke/run.mjs', 'tests/smoke/explore.mjs']) assert.doesNotMatch(read(file), /EXERCISE_RESULTS_V2/, file);

console.log('One meaning of a set: kinds, tonnage, records and words of every exercise.');
