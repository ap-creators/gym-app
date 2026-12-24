import assert from 'node:assert/strict';
import fs from 'node:fs';
import { formatExerciseCount, formatRussianCount } from '../src/lib/formatRussianCount.js';
import { workoutPart, workoutScreen } from './workout-screen-source.mjs';

const read = (path) => fs.readFileSync(path, 'utf8');

const app = read('src/App.jsx');
const home = read('src/components/HomeScreen.jsx');
const nutrition = read('src/components/NutritionScreen.jsx');
const activeWorkout = workoutPart('ActiveWorkout.jsx');
const openedWorkout = workoutPart('OpenedWorkout.jsx');
const workout = workoutScreen();
const workoutSessions = read('src/lib/workoutSessions.js');
const settings = read('src/components/SettingsScreen.jsx');

assert.equal(formatExerciseCount(1), '1 упражнение');
assert.equal(formatExerciseCount(2), '2 упражнения');
assert.equal(formatExerciseCount(5), '5 упражнений');
assert.equal(formatExerciseCount(11), '11 упражнений');
assert.equal(formatExerciseCount(21), '21 упражнение');
assert.equal(formatRussianCount(22, ['тренировка', 'тренировки', 'тренировок']), '22 тренировки');

assert.doesNotMatch(home, /formatExerciseCount\(workout\.exerciseCount\)/, 'The Home workout card no longer displays the exercise count');
assert.doesNotMatch(app, /completion:\s*0/);

assert.doesNotMatch(workout, /Прервать тренировку/);
assert.doesNotMatch(workout, /onAbandon=/);
// The running workout itself offers no way to interrupt it; only the start of another one does (tests/another-workout-choice.mjs).
assert.doesNotMatch(workoutPart('ActiveWorkout.jsx', 'OpenedWorkout.jsx', 'LeaveOrPauseDialog.jsx', 'LoadedWorkout.jsx'), /abandonWorkout/);
assert.match(activeWorkout, /workout-pause-button/);
assert.match(activeWorkout, /onPauseRequest/);
assert.doesNotMatch(workout, /MutationObserver/);
assert.doesNotMatch(workout, /onClickCapture/);
assert.match(openedWorkout, /onPauseRequest=\{requestPause\}/);
assert.match(openedWorkout, /onBack=\{requestLeave\}/);

assert.doesNotMatch(app, /if \(current === 'workout-session'\) \{[\s\S]{0,180}setWorkoutScheduledId\(null\)/);
assert.match(app, /if \(current === 'workout-session'\) return current/);

assert.match(nutrition, /Избранное/);
assert.match(nutrition, /Приём пищи/);
assert.match(nutrition, /Цель/);

assert.match(settings, /kg/);
assert.match(settings, /lb/);
assert.match(settings, /theme/);
assert.match(settings, /language/);

assert.match(workoutSessions, /\.eq\('status', 'completed'\)/);
// The best set is of the working sets only: isRanked leaves the warm-up out (tests/set-result.mjs).
assert.match(workoutSessions, /const kinds = bestByKind\(/);

console.log('MVP core contract tests passed.');
