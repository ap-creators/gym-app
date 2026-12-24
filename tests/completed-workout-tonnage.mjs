import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { completedWorkoutExerciseRows, isPersonalRecord, workingTonnage } from '../src/lib/completedWorkoutTonnage.js';
import { workoutPart } from './workout-screen-source.mjs';

const legacy = { setType: 'working', completed: true, weight: '50', reps: '10' };
const each = { metricContract: { measurement_type: 'weight_reps', load_mode: 'dumbbell_each' } };
const dumbbell = { ...legacy, weight: '12.5', reps: '8' };
const barbell = { ...legacy, weight: '40', reps: '6' };
const warmup = { ...legacy, setType: 'warmup', weight: '30' };
const incomplete = { ...legacy, completed: false };
const withoutReps = { ...legacy, reps: '' };
const withoutWeight = { ...legacy, weight: '' };
// What the numbers of a set are is checked in tests/set-result.mjs; here, the sum over a workout.
const tonnageOf = (sets, exercise = {}) => workingTonnage([{ id: 'one', ...exercise, sets }]);
assert.equal(tonnageOf([legacy, dumbbell, barbell]), 840);
assert.equal(tonnageOf([warmup, incomplete, withoutReps, withoutWeight]), 0);
assert.equal(workingTonnage([]), 0);
assert.equal(tonnageOf([{ ...dumbbell, weight: Number.NaN }]), 0);
assert.equal(tonnageOf([dumbbell], each), 100, 'the weight of one dumbbell is never doubled');
assert.equal(tonnageOf([{ ...legacy, weight: '0' }]), 0);
// Issue #317: the same two columns under other exercises. Help and seconds are no tonnage; an added weight and steps are.
assert.equal(tonnageOf([legacy], { equipment: 'Гравитрон' }), 0);
assert.equal(tonnageOf([legacy], { equipment: 'Турник', movementType: 'Удержание' }), 0);
assert.equal(tonnageOf([legacy], { equipment: 'Турник' }), 500);
assert.equal(tonnageOf([legacy], { equipment: 'Свой вес', canonicalKey: 'rebuild_legs_33' }), 500);

const screen = workoutPart('CompletedWorkout.jsx', 'AbandonedWorkout.jsx');
const completed = screen.slice(screen.indexOf('function CompletedWorkout('), screen.indexOf('function AbandonedWorkout('));
assert.match(screen, /import \{ completedWorkoutExerciseRows, isPersonalRecord, workingTonnage \} from '\.\.\/\.\.\/lib\/completedWorkoutTonnage\.js'/);
assert.match(completed, /const tonnage = workingTonnage\(entry\.workout\.exercises\)/);
assert.match(completed, /completedWorkoutExerciseRows\(entry\.workout\.exercises\)/);
assert.match(completed, /<div className="completed-result-table">/);
assert.doesNotMatch(completed, /Результаты по типам нагрузки/, 'Completed workout no longer contains the extra load-type section');
assert.match(completed, /<CompletedWorkoutEditor/, 'Editing completed sets remains possible');
assert.match(completed, /return isPersonalRecord\(row\.best, history\?\.bests\) \? row\.exercise\.id : null;/, 'Every kind of result can be a record, against its own kind (#206)');
// Regression: all session exercises must show in the completed workout,
// including a manually added one even if its metric is not weight/reps.
const planned = { id: 'planned', name: 'Жим', exerciseId: 'a', sets: [legacy] };
const added = { id: 'added', name: 'Тяга гантели', exerciseId: 'b', addedInWorkout: true, ...each, sets: [dumbbell] };
const addedBodyweight = { id: 'bodyweight', name: 'Подтягивания', exerciseId: 'c', addedInWorkout: true, metricContract: { measurement_type: 'bodyweight_reps', load_mode: 'bodyweight' }, sets: [withoutWeight] };
const addedDuration = { id: 'duration', name: 'Планка', exerciseId: 'd', addedInWorkout: true, metricContract: { measurement_type: 'duration', load_mode: 'none' }, sets: [{ ...legacy, weight: '', reps: '50' }] };
const unfinished = { id: 'unfinished', name: 'Новое упражнение', exerciseId: 'e', addedInWorkout: true, sets: [] };
const programAdded = { id: 'program-added', name: 'Приседания', exerciseId: 'f', addedInWorkout: false, sets: [barbell] };
const exercises = [planned, added, addedBodyweight, addedDuration, unfinished, programAdded];
const rows = completedWorkoutExerciseRows(exercises);
assert.deepEqual(rows.map(row => row.exercise.id), exercises.map(exercise => exercise.id),
  'All session exercises remain in order, including session-only and program-scope additions');
assert.equal(rows[1].summary, '12.5 кг / снаряд × 8');
assert.equal(rows[2].summary, '10 повт.');
assert.equal(rows[3].summary, '50 сек');
assert.equal(rows[4].summary, '—');
assert.equal(rows[5].summary, '40 кг × 6');
assert.equal(workingTonnage(exercises), 840);
assert.deepEqual([rows[2].best.weightKind, rows[2].best.weight, rows[2].best.amount], ['added', null, 10], 'Bodyweight repetitions are ranked as such, no weight is invented');

// The regression seen in a real completed workout: values were autosaved on
// an exercise added in-session, but the checkmark was never pressed. The set
// stays incomplete in storage, yet must not render as a misleading dash.
const uncheckedAdded = { id: 'saved-added', name: 'Тяга блока', addedInWorkout: true,
  sets: [{ ...legacy, weight: '65', reps: '12', completed: false }] };
const uncheckedDumbbells = { id: 'saved-each', name: 'Жим гантелей', addedInWorkout: true, ...each, sets: [{ ...dumbbell, completed: false }] };
const uncheckedHold = { id: 'saved-hold', name: 'Планка', addedInWorkout: true, metricContract: { measurement_type: 'duration', load_mode: 'none' }, sets: [{ ...legacy, weight: '', reps: '90', plannedReps: 60, completed: false }] };
const fakePlanned = { id: 'planned-reps', name: 'Без результата', addedInWorkout: false,
  sets: [{ ...legacy, completed: false, weight: '', reps: '10' }] };
assert.equal(isPersonalRecord(completedWorkoutExerciseRows([uncheckedAdded])[0].best, []), false);
const summaries = completedWorkoutExerciseRows([uncheckedAdded, uncheckedDumbbells, uncheckedHold, fakePlanned]);
assert.equal(summaries[0].summary, '65 кг × 12 (не отмечен)');
assert.equal(summaries[1].summary, '12.5 кг / снаряд × 8 (не отмечен)');
assert.equal(summaries[2].summary, '90 сек (не отмечен)');
assert.equal(summaries[3].summary, '—', 'Scheduled repetitions alone are not a saved workout result');
assert.equal(summaries[0].best, null, 'Unmarked results must not be treated as personal records');
assert.equal(workingTonnage([uncheckedAdded, uncheckedDumbbells]), 0,
  'Showing a saved value must not silently mark it completed or add it to tonnage');

assert.match(completed, /row\.summary/, 'The same inclusive summary appears in result cards and sharing');
assert.match(completed, /<span>Результат<\/span>/);
const loader = readFileSync('src/lib/workoutSessions.js', 'utf8');
assert.match(loader, /\.from\('workout_session_exercises'\)[\s\S]*?\.eq\('workout_session_id', sessionId\)/,
  'Completed sessions load every exercise in the actual workout, not only planned program exercises');
console.log('Completed workout tonnage and manually added exercise summaries passed.');
