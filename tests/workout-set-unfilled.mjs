import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fillEmptyFromHints, rowHints } from '../src/lib/previousWorkoutHints.js';
import { workoutPart, workoutScreen } from './workout-screen-source.mjs';
// Windows checkouts get CRLF: the multi-line matches below are written with \n.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// Issue #289: ✓ on a set with empty cells records what they show in grey, last time's values. Only a set
// with nothing to record is refused, and it says so in its own row: a pale red plate, no words in the footer.

// --- An empty cell takes its grey value; a typed one is never replaced.
const typed = { weight: '', reps: '' };
assert.deepEqual(fillEmptyFromHints(typed, { weight: '42.5', reps: '8' }), { weight: '42.5', reps: '8' });
assert.deepEqual(fillEmptyFromHints({ weight: '50', reps: '' }, { weight: '42.5', reps: '8' }), { weight: '50', reps: '8' });
assert.deepEqual(fillEmptyFromHints({ weight: '', reps: '12' }, { weight: '42.5', reps: '8' }), { weight: '42.5', reps: '12' });
assert.deepEqual(fillEmptyFromHints({ weight: null, reps: undefined }, { weight: '42.5', reps: '8' }), { weight: '42.5', reps: '8' });
assert.deepEqual(fillEmptyFromHints({ weight: '0', reps: '0' }, { weight: '42.5', reps: '8' }), { weight: '0', reps: '0' }, 'a typed zero is a typed value');
const full = { weight: '50', reps: '12' };
assert.equal(fillEmptyFromHints(full, { weight: '42.5', reps: '8' }), full, 'nothing to add: the same object');
assert.equal(fillEmptyFromHints(typed, { weight: '', reps: '' }), typed, 'no grey values: nothing is invented');
assert.equal(fillEmptyFromHints(typed, null), typed);

// --- The grey values of a row: last time's; with no reps from last time, the planned ones.
assert.deepEqual(rowHints({ weight: '42.5', reps: '8' }, 10), { weight: '42.5', reps: '8' });
assert.deepEqual(rowHints(null, 10), { weight: '', reps: '10' });
assert.deepEqual(rowHints({ weight: '42.5', reps: '' }, 10), { weight: '42.5', reps: '10' });
assert.deepEqual(rowHints(null, null), { weight: '', reps: '' }, 'a set added in the workout, never done before');

// --- The row.
const screen = workoutPart('SetRow.jsx', 'ActiveWorkout.jsx');
const between = (from, to) => screen.slice(screen.indexOf(from), screen.indexOf(to));
const row = between('function SetRow(', 'function ActiveWorkout(');
// The plan of an exercise that was replaced is not offered (#362).
assert.match(row, /const hints=rowHints\(previous,plannedAmount\(exercise,set\)\);/);
// What ✓ records is what the cells show: both read the same `hints`.
assert.match(row, /const weightHint=hints\.weight!==''\?/);
assert.match(row, /const repsHint=hints\.reps\|\|'—';/);
const toggle = row.slice(row.indexOf('function toggle(){'), row.indexOf('function retry(){'));
assert.match(toggle, /if\(!setRef\.current\.completed\)\{/, 'taking ✓ off fills nothing');
assert.match(toggle, /const filled=fillEmptyFromHints\(snapshot,hints\);/);
assert.match(toggle, /if\(!filled\.reps\|\|Number\(filled\.reps\)<=0\)\{setUnfilled\(true\);return Promise\.resolve\(\);\}/, 'nothing to record: the row is marked and nothing is sent');
// The filled values become the row's draft, so a ✓ that fails to save still carries them (#179).
assert.match(toggle, /draftRef\.current=filled;\s*dirtyRef\.current=true;\s*writeSetDraft\(set\.id,filled\);\s*setWeight\(toDisplayWeight\(filled\.weight,unit\)\);\s*setReps\(filled\.reps\);/);
assert.ok(toggle.indexOf('fillEmptyFromHints') < toggle.indexOf('onToggle('), 'the values are filled before ✓ is sent');
assert.match(row, /\$\{unfilled\?' unfilled':''\}/);
assert.match(row, /function changeWeight\(value\)\{\s*setUnfilled\(false\);/, 'typing takes the mark off');
assert.match(row, /function changeReps\(value\)\{\s*setUnfilled\(false\);/);
assert.match(row, /aria-invalid=\{unfilled\|\|undefined\}/);
assert.match(row, /unfilled\?`Подход пуст: введите \$\{amountFieldName\(exercise\)\.toLowerCase\(\)\}`/, 'a screen reader hears what the colour shows');

// --- The footer has no words about an empty set.
assert.doesNotMatch(workoutScreen(), /перед завершением подхода/);
const tick = between('async function toggleComplete(', 'function noteSetNumbers(');
assert.match(tick, /if \(!set\.completed && \(!set\.reps \|\| Number\(set\.reps\) <= 0\)\) return false;/);
assert.equal(tick.match(/setLocalError\(/g).length, 1, 'only the reset before a save');
assert.match(tick, /setLocalError\(''\);/);

// --- Styles: the plate of a set that did not reach the server (#179), theme tokens only.
// The screen imports no sheet of its own (#210). The rules of an unfilled set stand in the sheet of the
// workout under their own heading, right after those of an unsaved set (#179), as their files were imported.
assert.doesNotMatch(workoutScreen(), /import '[^']+\.css';/);
const sheet = read('src/styles/workout.css');
const part = (start, end) => {
  const from = sheet.indexOf(start);
  assert.ok(from >= 0, `missing ${start}`);
  const to = sheet.indexOf(end, from);
  assert.ok(to > from, `missing ${end}`);
  return sheet.slice(from, to);
};
const unsavedCss = part('/* Issue #179: a set that did not reach the server shows it in its own row, without text:', '/* Issue #289: ✓ on a set with nothing to record');
const css = part('/* Issue #289: ✓ on a set with nothing to record', '/* Issue #168: a superset in an active workout').replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(sheet.indexOf(unsavedCss) < sheet.indexOf('/* Issue #289: ✓ on a set with nothing to record'), 'the unfilled set comes after the unsaved one');
const plate = /background: color-mix\(in srgb, var\(--workout-danger\) 10%, var\(--surface\)\);/;
assert.match(css, /\.exercise-set-row\.unfilled \{\s*background: color-mix\(in srgb, var\(--workout-danger\) 10%, var\(--surface\)\);/);
assert.match(unsavedCss, plate, 'the same plate as an unsaved set');
assert.match(css, /\.exercise-set-row\.unfilled input \{\s*background: var\(--surface\);/);
assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\brgba?\(/i);

console.log('✓ on an empty set records last time\'s values or marks the row.');
