import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fillEmptyFromHints, legacyRowHints } from '../src/lib/previousWorkoutHints.js';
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
// The other fields of a results v2 draft stay as they are.
assert.deepEqual(fillEmptyFromHints({ measurement_type: 'bodyweight_reps', weight: '', reps: null }, { weight: '0', reps: '8' }),
  { measurement_type: 'bodyweight_reps', weight: '0', reps: '8' });

// --- The grey values of a weight × reps row: last time's; with no reps from last time, the planned ones.
assert.deepEqual(legacyRowHints({ weight: '42.5', reps: '8' }, 10), { weight: '42.5', reps: '8' });
assert.deepEqual(legacyRowHints(null, 10), { weight: '', reps: '10' });
assert.deepEqual(legacyRowHints({ weight: '42.5', reps: '' }, 10), { weight: '42.5', reps: '10' });
assert.deepEqual(legacyRowHints(null, null), { weight: '', reps: '' }, 'a set added in the workout, never done before');

// --- The weight × reps row.
const screen = workoutPart('LegacySetRow.jsx', 'ActiveWorkout.jsx');
const between = (from, to) => screen.slice(screen.indexOf(from), screen.indexOf(to));
const row = between('function LegacySetRow(', 'function ActiveWorkout(');
assert.match(row, /const hints=legacyRowHints\(previous,set\.plannedReps\);/);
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
assert.match(row, /unfilled\?'Подход пуст: введите повторы'/, 'a screen reader hears what the colour shows');

// --- The footer has no words about an empty set.
assert.doesNotMatch(workoutScreen(), /перед завершением подхода/);
const tick = between('async function toggleComplete(', 'function noteSetNumbers(');
assert.match(tick, /if \(!set\.completed && \(!set\.reps \|\| Number\(set\.reps\) <= 0\)\) return false;/);
assert.equal(tick.match(/setLocalError\(/g).length, 1, 'only the reset before a save');
assert.match(tick, /setLocalError\(''\);/);

// --- The results v2 row does the same with its own fields.
const v2 = read('src/components/ResultSetV2.jsx');
const save = v2.slice(v2.indexOf('async function save(completed) {'), v2.indexOf('useEffect(()=>{if(!set.resultV2)'));
assert.match(save, /const hints=completed\?Object\.fromEntries\(entryFieldsV2\(draft\.measurement_type\)\.map\(field=>\[field,previousResultV2Value\(previous,field,draft\.load_mode\)\]\)\):null;/);
assert.match(save, /const result=\{\.\.\.fillEmptyFromHints\(draft,hints\),set_type:set\.setType,completed\};/);
assert.match(save, /catch\{setUnfilled\(true\);return;\}/, 'text that is not a number marks the row too');
assert.match(save, /if\(validateResultV2\(result\)\.length\)\{setUnfilled\(true\);return;\}/);
assert.doesNotMatch(v2, /Заполните необходимые значения/);
assert.match(v2, /const patch = \(key,value\) => \{setUnfilled\(false\);/);
assert.match(v2, /\$\{unfilled\?' unfilled':''\}/);
assert.match(v2, /unfilled\?'Подход пуст: введите значения'/);

// --- Styles: the plate of a set that did not reach the server (#179), theme tokens only.
assert.match(screen, /import '\.\.\/\.\.\/workout-set-save-error\.css';\nimport '\.\.\/\.\.\/workout-set-unfilled\.css';/);
const css = read('src/workout-set-unfilled.css').replace(/\/\*[\s\S]*?\*\//g, '');
const plate = /background: color-mix\(in srgb, var\(--workout-danger\) 10%, var\(--surface\)\);/;
assert.match(css, /\.exercise-set-row\.unfilled,\s*\.result-set-v2\.compact\.unfilled \{\s*background: color-mix\(in srgb, var\(--workout-danger\) 10%, var\(--surface\)\);/);
assert.match(read('src/workout-set-save-error.css'), plate, 'the same plate as an unsaved set');
assert.match(css, /\.exercise-set-row\.unfilled input,\s*\.result-set-v2\.compact\.unfilled input \{\s*background: var\(--surface\);/);
assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\brgba?\(/i);

console.log('✓ on an empty set records last time\'s values or marks the row.');
