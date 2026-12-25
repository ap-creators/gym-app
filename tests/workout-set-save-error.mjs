import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flushPendingSetEdits, registerSetFlusher } from '../src/lib/resultDraftGuard.js';
import { failedSetsError, failedSetsMessage, refusedSetRows, repeatsSave, withSaveFailure, withoutSaveFailure } from '../src/lib/setSaveFailures.js';
import { labelSets, orderSets } from '../src/lib/setOrder.js';
import { workoutPart } from './workout-screen-source.mjs';
// Windows checkouts get CRLF: the multi-line matches below are written with \n.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// Issue #179: «Не удалось сохранить подход. Нет связи с сервером…» in the footer did not say which set it meant.
// The owner chose the mark in the row alone: a pale red row with ↻ in place of ✓ and no text (variant 3).

// --- The message names the exercise and the sets, and keeps the reason.
const offline = 'Не удалось сохранить подход. Нет связи с сервером. Проверьте интернет и повторите.';
const pullUps = 'Подтягивания в гравитроне прямым хватом';
const rdl = 'Румынская тяга с гантелями';
assert.equal(failedSetsMessage([]), '');
assert.equal(failedSetsMessage([{ exerciseName: pullUps, setLabel: '3', message: offline }]),
  'Не сохранён подход 3 в упражнении «Подтягивания в гравитроне прямым хватом». Нет связи с сервером. Проверьте интернет и повторите.');
assert.equal(failedSetsMessage(['Р1', '1', '2'].map((setLabel) => ({ exerciseName: rdl, setLabel, message: offline }))),
  'Не сохранены подходы Р1, 1 и 2 в упражнении «Румынская тяга с гантелями». Нет связи с сервером. Проверьте интернет и повторите.');
assert.equal(failedSetsMessage([{ exerciseName: pullUps, setLabel: '1', message: offline }, { exerciseName: pullUps, setLabel: '3', message: offline }, { exerciseName: rdl, setLabel: '2', message: offline }]),
  'Не сохранены подходы: «Подтягивания в гравитроне прямым хватом» — 1, 3; «Румынская тяга с гантелями» — 2. Нет связи с сервером. Проверьте интернет и повторите.');
assert.equal(failedSetsMessage([{ exerciseName: rdl, setLabel: '2', message: 'Проверьте вес и повторы: значение вне допустимого диапазона.' }]),
  'Не сохранён подход 2 в упражнении «Румынская тяга с гантелями». Проверьте вес и повторы: значение вне допустимого диапазона.');
assert.equal(failedSetsMessage([{ exerciseName: rdl, setLabel: '2', message: 'Не удалось сохранить подход.' }]),
  'Не сохранён подход 2 в упражнении «Румынская тяга с гантелями».');

// --- Only values the server refuses get words in the footer: by the labels of the rows, in the order of the screen.
const set = (id, setNumber, setType = 'working') => ({ id, setNumber, setType });
const exercises = [
  { id: 'e1', name: pullUps, sets: [set('a', 1), set('b', 2), set('w', 3, 'warmup')] },
  { id: 'e2', name: rdl, sets: [set('c', 1)] },
];
const shown = (sets) => labelSets(orderSets(sets));
let failures = {};
assert.deepEqual(refusedSetRows(exercises, failures, shown), []);
failures = withSaveFailure(failures, 'a', { message: offline, completed: false });
assert.deepEqual(refusedSetRows(exercises, failures, shown), [], 'a lost connection shows in the row only');
for (const id of ['c', 'b', 'w', 'deleted']) failures = withSaveFailure(failures, id, { message: 'x', invalidValues: true, completed: false });
assert.deepEqual(refusedSetRows(exercises, failures, shown).map((row) => [row.exerciseName, row.setLabel]), [[pullUps, 'Р1'], [pullUps, '2'], [rdl, '1']]);

// --- A failed ✓ stays reported until a save carries it: the values saved right after it are not enough.
failures = withSaveFailure({}, 'a', { message: offline, completed: true, ticked: true });
failures = withSaveFailure(failures, 'a', { message: offline, completed: false });
assert.equal(failures.a.completed, true, 'a failed autosave does not forget the tick');
assert.equal(withoutSaveFailure(failures, 'a', false), failures);
assert.deepEqual(withoutSaveFailure(failures, 'a', true), {});
failures = withSaveFailure({}, 'a', { message: offline, completed: false });
assert.deepEqual(withoutSaveFailure(failures, 'a', false), {}, 'values saved on a later try');
assert.equal(withSaveFailure(failures, 'a', { message: offline, completed: true, ticked: true }).a.completed, true, 'the latest tap counts');
assert.deepEqual(withoutSaveFailure(failures, 'a'), {}, 'a saved ✓ carries the values too');

// --- ↻ repeats a ✓ or the values of a recorded set; an unticked set keeps ✓, which sends its values too.
assert.equal(repeatsSave(undefined, true), false);
assert.equal(repeatsSave({ completed: true }, false), true, 'the ✓ did not get through');
assert.equal(repeatsSave({ completed: false }, true), true, 'the ✓ could not be taken off');
assert.equal(repeatsSave({ completed: true }, true), true, 'new values of a recorded set');
assert.equal(repeatsSave({ completed: false }, false), false);

// --- Finishing and adding an exercise name every set that did not reach the server, top to bottom.
const failing = (row) => async () => { throw failedSetsError([row]); };
const stops = [
  registerSetFlusher('late', failing({ exerciseName: rdl, setLabel: '2', order: 1001, message: offline })),
  registerSetFlusher('early', failing({ exerciseName: pullUps, setLabel: '3', order: 2, message: offline })),
];
await assert.rejects(flushPendingSetEdits(), (error) => {
  assert.equal(error.message, 'Не сохранены подходы: «Подтягивания в гравитроне прямым хватом» — 3; «Румынская тяга с гантелями» — 2. Нет связи с сервером. Проверьте интернет и повторите.');
  assert.equal(error.failedSets.length, 2);
  return true;
});
stops.forEach((stop) => stop());

// --- The screen: both ways of saving a row report the set, the row is marked and offers ↻.
const screen = workoutPart('SetRow.jsx', 'ActiveWorkout.jsx', 'LoadedWorkout.jsx');
const between = (from, to) => screen.slice(screen.indexOf(from), screen.indexOf(to));
for (const [from, to] of [['async function saveSet(', 'function cancelRestOfSet('], ['async function toggleComplete(', 'function noteSetNumbers(']]) {
  const body = between(from, to);
  assert.match(body, /setSaveFailures\(\(current\) => withSaveFailure\(current, set\.id,/);
  assert.match(body, /setSaveFailures\(\(current\) => withoutSaveFailure\(current, set\.id/);
  assert.doesNotMatch(body, /setLocalError\(e\.message\)/, 'no nameless message in the footer');
}
assert.match(screen, /error \|\| localError \|\| failedSetsMessage\(refusedSetRows\(workout\.exercises, saveFailures, buildDisplaySets\)\)/);
assert.match(screen, /failure=\{saveFailures\[set\.id\]\}[^>]*onPersist=\{\(next, ticked\) => saveSet\(exercise, next, ticked\)\}/);
assert.match(screen, /catch \(e\) \{ if \(!e\.failedSets\) setError\(e\.message\); \}/, 'the question named these sets and their rows are marked');
const row = between('function SetRow(', 'function ActiveWorkout(');
assert.match(row, /\$\{failure\?' unsaved':''\}/);
assert.match(row, /onClick=\{repeats\?retry:toggle\}[^>]*>\{repeats\?<RepeatIcon \/>:<CheckIcon \/>\}/);
assert.match(row, /repeats\?'Подход не сохранён, повторить'/, 'a screen reader hears what the colour shows');
assert.match(read('src/lib/workoutSessions.js'), /'Проверьте вес и повторы: значение вне допустимого диапазона\.'\), \{ invalidValues: true \}/);
assert.match(row, /failure\.completed!==Boolean\(set\.completed\)\?toggle\(\):onPersistDraft\(\)/);

// Finishing, pausing and the connection coming back repeat a failed ✓ too, without starting its rest.
assert.match(row, /const flushUnsaved=useEffectEvent\(\(\)=>\{clearTimer\(\);return persistUnsaved\(\);\}\);/);
assert.match(row, /registerSetFlusher\(set\.id,\(\)=>flushUnsaved\(\)\)/);
assert.match(row, /return onPersist\(\{\.\.\.setRef\.current,\.\.\.snapshot,completed:wanted\},true\)/);

// --- Styles: the same red as an unconfirmed results v2 row, theme tokens only.
// The screen imports no sheet of its own (#210). The rules of an unsaved set stand in the sheet of the
// workout under their own heading, up to the heading of #289: the checks are about that part only.
assert.doesNotMatch(screen, /import '[^']+\.css';/);
const sheet = read('src/styles/workout.css');
const part = (start, end) => {
  const from = sheet.indexOf(start);
  assert.ok(from >= 0, `missing ${start}`);
  const to = sheet.indexOf(end, from);
  assert.ok(to > from, `missing ${end}`);
  return sheet.slice(from, to);
};
const css = part('/* Issue #179: a set that did not reach the server shows it in its own row, without text:', '/* Issue #289: ✓ on a set with nothing to record').replace(/\/\*[\s\S]*?\*\//g, '');
assert.match(css, /\.exercise-set-row\.unsaved \{\s*background: color-mix\(in srgb, var\(--workout-danger\) 10%, var\(--surface\)\);/);
assert.match(css, /\.exercise-set-row\.unsaved \.exercise-set-check \{\s*border-color: var\(--workout-danger\);/);
assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\brgba?\(/i);

console.log('Failed set saves are marked in their rows.');
