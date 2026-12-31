// Issue #349: a result of a past workout is corrected in «История». A row of the table opens the sets of
// that workout as fields, with «кг / lbs» for the unit the weights are written in. The owner's case: «40»
// was pounds and went down as kilograms; the switch alone puts it right, the number stays 40.
// What the person sees is walked by the tester (the path Т32).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { historyEditChanges, historyEditRows } from '../src/lib/historyEdits.js';
import { workoutPart } from './workout-screen-source.mjs';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// ---- The rows of the form: every completed set of the workout, warm-ups first, named as on a card.
const set = (id, setNumber, weight, reps, setType = 'working') => ({ id, setNumber, setType, weight: String(weight), reps: String(reps), completed: true, completedAt: '2026-11-11T17:00:00Z' });
const workout = { id: 'w', date: '2026-11-11T18:00:00Z', sets: [set('a', 2, 40, 12), set('b', 3, 40, 12), set('warm', 1, 20, 15, 'warmup'), set('c', 4, 40, 10)] };
assert.deepEqual(historyEditRows(workout, 'kg'), [
  { id: 'warm', label: 'Р1', weight: '20', reps: '15' },
  { id: 'a', label: '1', weight: '40', reps: '12' },
  { id: 'b', label: '2', weight: '40', reps: '12' },
  { id: 'c', label: '3', weight: '40', reps: '10' },
]);
// A workout shown in pounds opens in pounds.
assert.deepEqual(historyEditRows({ sets: [set('p', 1, 20.41, 12)] }, 'lb'), [{ id: 'p', label: '1', weight: '45', reps: '12' }]);
assert.deepEqual(historyEditRows({ sets: [{ id: 'e', setNumber: 1, setType: 'working', weight: '', reps: '12', completed: true }] }), [{ id: 'e', label: '1', weight: '', reps: '12' }], 'own weight: an empty weight');
assert.deepEqual(historyEditRows(null), []);

// ---- What is written.
const rows = historyEditRows(workout, 'kg');
const saved = (changes) => changes.map(({ id, values }) => [id, values.weight, values.reps]);
// Nothing touched: nothing to write.
assert.deepEqual(historyEditChanges(workout, rows, { unit: 'kg', shownUnit: 'kg' }), []);
// The owner's case: the unit alone. 40 stays 40 on the screen and is kept as 18.14 kg; every set of the
// workout follows, the warm-up too (its grey value in the next workout comes from it).
const asPounds = historyEditChanges(workout, rows, { unit: 'lb', shownUnit: 'kg' });
assert.deepEqual(saved(asPounds), [['a', '18.14', '12'], ['b', '18.14', '12'], ['warm', '9.07', '15'], ['c', '18.14', '10']]);
// The set stays a completed one, done when it was done.
for (const { values } of asPounds) assert.deepEqual([values.completed, values.completedAt, values.setType === 'warmup' || values.setType === 'working'], [true, '2026-11-11T17:00:00Z', true]);
// One number: only its set is written. A comma is a decimal point.
const typed = rows.map((item) => (item.id === 'b' ? { ...item, weight: '42,5', reps: '11' } : item));
assert.deepEqual(saved(historyEditChanges(workout, typed, { unit: 'kg', shownUnit: 'kg' })), [['b', '42.5', '11']]);
// A weight nobody touched is not rounded a second time: 20.41 kg shown as 45 lbs stays 20.41.
const pounds = { sets: [set('p', 1, 20.41, 12), set('q', 2, 20.41, 10)] };
const poundRows = historyEditRows(pounds, 'lb').map((item) => (item.id === 'q' ? { ...item, reps: '11' } : item));
assert.deepEqual(saved(historyEditChanges(pounds, poundRows, { unit: 'lb', shownUnit: 'lb' })), [['q', '20.41', '11']]);
// Shown in pounds and said to be kilograms: the number on the screen is the kilograms.
assert.deepEqual(saved(historyEditChanges(pounds, historyEditRows(pounds, 'lb'), { unit: 'kg', shownUnit: 'lb' })), [['p', '45', '12'], ['q', '45', '10']]);
// A weight can be taken away; the amount cannot: a completed set has one.
assert.deepEqual(saved(historyEditChanges(workout, rows.map((item) => (item.id === 'a' ? { ...item, weight: '' } : item)), { unit: 'kg', shownUnit: 'kg' })), [['a', '', '12']]);
const refused = (patch, options = {}) => { try { historyEditChanges(workout, rows.map((item) => (item.id === 'a' ? { ...item, ...patch } : item)), { unit: 'kg', shownUnit: 'kg', ...options }); return null; } catch (error) { return error.message; } };
assert.equal(refused({ reps: '' }), 'Чтобы отметить подход выполненным, укажите количество повторений.');
assert.equal(refused({ reps: '0' }), 'Повторения должны быть от 1 до 999.');
assert.equal(refused({ reps: '7.5' }), 'Повторения должны быть от 1 до 999.');
assert.equal(refused({ weight: 'сорок' }), 'Вес должен быть от 0 до 10 000 кг.');
assert.equal(refused({ weight: '-5' }), 'Вес должен быть от 0 до 10 000 кг.');
// The amount is named as the exercise counts it.
assert.equal(refused({ reps: '' }, { exercise: { movementType: 'Удержание' } }), 'Чтобы отметить подход выполненным, укажите время в секундах.');
// Refused as a whole: a wrong number in one set writes none of the others.
assert.throws(() => historyEditChanges(workout, rows.map((item) => (item.id === 'c' ? { ...item, reps: '' } : { ...item, weight: '50' })), { unit: 'kg', shownUnit: 'kg' }));

// ---- The sheet.
const screen = workoutPart('HistoryModal.jsx', 'ActiveWorkout.jsx');
const modal = screen.slice(screen.indexOf('export function HistoryModal('), screen.indexOf('function ActiveWorkout('));
const form = screen.slice(screen.indexOf('function HistoryEdit('), screen.indexOf('export function HistoryModal('));
// A row with results is a button named by its day; a workout kept only for its note is not one.
assert.match(modal, /const Row = editable && row\.cells\.length \? 'button' : 'div';/);
assert.match(modal, /type: 'button', 'aria-label': `Изменить результат: \$\{formatHistoryDay\(row\.date\)\}`, onClick: \(\) => setEditingId\(row\.id\)/);
assert.match(modal, /\{Row === 'button' && <span className="history-log-edit"><PencilIcon \/><\/span>\}/);
assert.match(modal, /const editable = Boolean\(onSaveEdit\);/, 'without a way to save there is nothing to open');
// The form stands in place of the table, in the unit its row is shown in, and is new for every workout.
assert.match(modal, /\{editing \? <HistoryEdit key=\{editing\.id\} workout=\{editing\} exercise=\{exercise\} shownUnit=\{rows\.find\(\(row\) => row\.id === editing\.id\)\?\.unit \?\? unit\} onSave=\{onSaveEdit\} onClose=\{closeEdit\} \/> : <>/);
assert.match(modal, /<span>\{editing \? 'Изменить результат' : 'История упражнения'\}<\/span>/);
assert.match(modal, /const closeEdit = \(\) => \{ setSize\(HISTORY_ROWS_MAX\); setEditingId\(null\); \};/, 'back at the table, it is fitted anew');
// «кг / lbs» is the switch of the exercise menu; it changes the unit, never the numbers.
assert.match(form, /<div className="exercise-unit-toggle history-edit-units" role="group" aria-label="В чём записан вес">/);
assert.match(form, /\{\['kg', 'lb'\]\.map\(\(option\) => <button type="button" key=\{option\} className=\{unit === option \? 'active' : undefined\} aria-pressed=\{unit === option\} disabled=\{busy\} onClick=\{\(\) => \{ setError\(''\); setUnit\(option\); \}\}>\{weightUnitLabel\(option\)\}<\/button>\)\}/);
assert.doesNotMatch(form, /setUnit\([^)]*\);\s*setRows/, 'the numbers stay as typed');
// The columns are named as on the card of a workout, in the unit chosen.
assert.match(form, /<div className="history-edit-row head"><span>Подход<\/span><span>\{weightFieldName\(exercise, unit\)\}<\/span><span>\{amountFieldName\(exercise\)\}<\/span><\/div>/);
// Saving: checked first, nothing sent when nothing changed, the form stays open with the reason of a failure.
const save = form.slice(form.indexOf('async function save()'), form.indexOf('return <div className="history-edit">'));
assert.match(save, /try \{ changes = historyEditChanges\(workout, rows, \{ unit, shownUnit, exercise \}\); \} catch \(refusal\) \{ setError\(refusal\.message\); return; \}/);
assert.match(save, /if \(changes\.length === 0\) \{ onClose\(\); return; \}/);
assert.match(save, /try \{ await onSave\(changes\); onClose\(\); \} catch \(failure\) \{ setError\(failure\?\.message \|\| 'Не удалось сохранить изменения\.'\); setBusy\(false\); \}/);
assert.match(form, /\{error && <p className="history-edit-error" role="alert">\{error\}<\/p>\}/);
assert.match(form, /<button type="button" disabled=\{busy\} onClick=\{onClose\}>Отмена<\/button>\n\s*<button type="button" className="primary" disabled=\{busy\} onClick=\{save\}>\{busy \? 'Сохраняем…' : 'Сохранить'\}<\/button>/);

// ---- The workout screen: the sets are written, then «История» and the grey values are read again.
const active = workoutPart('ActiveWorkout.jsx');
assert.match(active, /async function saveHistoryEdit\(changes\) \{\n\s+for \(const change of changes\) await updatePerformedSet\(change\.id, change\.values\);\n\s+setPreviousVersion\(\(value\) => value \+ 1\);\n\s+const data = await getExerciseHistorySummary\(history\.exercise\.exerciseId, session\.id, history\.exercise\);\n\s+setHistory\(\(current\) => current && \{ \.\.\.current, data \}\);/);
assert.match(active, /\}, \[previousKeys, session\.id, programScheduledWorkoutId, previousVersion\]\);/, 'the grey values follow a corrected result');
assert.match(active, /<HistoryModal data=\{history\.data\} exercise=\{history\.exercise\} exerciseName=\{history\.exerciseName\} unit=\{history\.unit\} pastUnits=\{history\.pastUnits\} onSaveEdit=\{saveHistoryEdit\} /);

// ---- Styles: the two heights, the type scale, theme tokens only.
const sheet = read('src/styles/workout.css');
const css = sheet.slice(sheet.indexOf('/* Issue #349: a row of «История» is a button'), sheet.indexOf('/* Issue #179: a set that did not reach the server')).replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(css.length > 500, 'the rules of the form are in the sheet of the workout');
assert.match(css, /\.history-log\.editable \.history-log-row \{\s*grid-template-columns: 70px repeat\(var\(--history-sets, 3\), minmax\(0, 1fr\)\) 14px;/);
assert.match(css, /\.history-log-row > \.history-log-edit \{\s*grid-column: -1;/, 'the pencil is in the last column of a shorter workout too');
assert.match(css, /button\.history-log-row \{[^}]*border-bottom: 1px solid var\(--line\);[^}]*background: transparent;/);
assert.match(css, /\.history-edit-row input \{[^}]*height: var\(--control-small\);[^}]*border-radius: 10px;[^}]*font-size: 16px;/, 'a field of 32px; 16px keeps iOS from zooming in');
assert.match(css, /\.history-edit-head strong \{[^}]*font-size: var\(--text-h3\);/);
assert.match(css, /\.history-edit-row\.head > span \{[^}]*font-size: var\(--text-micro\);/);
assert.match(css, /\.history-edit-error \{[^}]*color: var\(--workout-danger\);[^}]*font-size: var\(--text-caption\);/);
assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'only theme tokens, so the dark theme needs no rule of its own');
// «Отмена» and «Сохранить» are the two buttons of the other sheets, 38px by the shared rule.
assert.match(read('src/styles/control-sizes.css'), /\.execution-settings-actions > button/);
assert.match(css, /\.history-edit \.execution-settings-actions > button\.primary \{\s*background: var\(--ink\);\s*color: var\(--surface\);/);

// ---- The stand, the docs, the list of paths.
const mock = read('tests/ui/workout-mock-services.js');
assert.match(mock, /historyEdits\.set\(id, \{ weight: values\.weight, reps: values\.reps \}\);/, 'the stand keeps a corrected result');
assert.match(read('tests/ui/README.md'), /#349/);
assert.match(read('docs/design-system.md'), /Correcting a past result in «История» — December 2026 \(#349\)/);
assert.match(read('docs/user-journeys.md'), /\*\*Т32\. Исправить прошлый результат\*\*/);
assert.match(read('package.json'), /node tests\/history-edits\.mjs/);
console.log('history edits: ok');
