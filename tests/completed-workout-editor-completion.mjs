import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { completedAdditionsPayload, initialCompletedSetDraft, newCompletedExercises, prepareCompletedSetUpdate } from '../src/lib/completedWorkoutEdits.js';
import { completedWorkoutExerciseRows, workingTonnage } from '../src/lib/completedWorkoutTonnage.js';
import { amountFieldName, weightFieldName } from '../src/lib/setCaptions.js';

const saved = { id: 'added-set', setType: 'working', completed: false, completedAt: null, weight: '65', reps: '12' };
const draft = initialCompletedSetDraft(saved);
assert.equal(draft.completed, false);
assert.equal(prepareCompletedSetUpdate(saved, draft), null, 'Saved metrics alone do not complete a set');
const finished = prepareCompletedSetUpdate(saved, { ...draft, completed: true });
assert.equal(finished.completed, true);
assert.equal(finished.weight, '65');
assert.equal(finished.reps, '12');
assert.equal(workingTonnage([{ sets: [saved] }]), 0);
assert.equal(workingTonnage([{ sets: [finished] }]), 780);
assert.equal(completedWorkoutExerciseRows([{ id: 'added', name: 'Тяга', addedInWorkout: true, sets: [finished] }])[0].summary, '65 кг × 12');
assert.equal(prepareCompletedSetUpdate(saved, { ...draft, weight: '70' }).completed, false);
assert.equal(prepareCompletedSetUpdate({ ...saved, completed: true }, { ...draft, completed: false }).completed, false);
assert.throws(() => prepareCompletedSetUpdate({ ...saved, reps: '' }, { ...draft, reps: '', completed: true }),
  /укажите количество повторений/);

// The cards of the old base are edited by the same two fields; a refusal speaks of what the second one is (#206).
const card = (measurement_type, load_mode) => ({ metricContract: { measurement_type, load_mode } });
const dumbbells = prepareCompletedSetUpdate({ ...saved, weight: '12.5', reps: '8' }, { weight: '12.5', reps: '8', completed: true }, card('weight_reps', 'dumbbell_each'));
assert.equal(workingTonnage([{ ...card('weight_reps', 'dumbbell_each'), sets: [dumbbells] }]), 100);
const hold = prepareCompletedSetUpdate({ ...saved, weight: '', reps: '45' }, { weight: '', reps: '45', completed: true }, card('duration', 'none'));
assert.deepEqual([hold.weight, hold.reps, hold.completed], ['', '45', true], 'a hold needs no weight');
const empty = { ...saved, weight: '', reps: '' };
assert.throws(() => prepareCompletedSetUpdate(empty, { weight: '10', reps: '', completed: true }, card('duration', 'none')), /укажите время в секундах/);
assert.throws(() => prepareCompletedSetUpdate(empty, { weight: '10', reps: '', completed: true }, card('carry', 'dumbbell_each')), /укажите количество шагов/);
assert.throws(() => prepareCompletedSetUpdate(empty, { weight: '', reps: '4.5', completed: false }, card('duration', 'none')), /Секунды должны быть от 1 до 999/);
// A set the two columns could not take (a carry by distance) is done and shows empty fields: left alone, it does
// not keep the other changes from being saved.
assert.equal(prepareCompletedSetUpdate({ ...empty, completed: true }, { weight: '', reps: '', completed: true }), null);
// A corrected set keeps the time it was done.
assert.equal(prepareCompletedSetUpdate({ ...saved, completed: true, completedAt: '2026-10-15T09:00:00Z' }, { weight: '70', reps: '12', completed: true }).completedAt, '2026-10-15T09:00:00Z');
// An added exercise knows its kind before it is saved.
const [plank] = newCompletedExercises([{ id: 'plank', name: 'Планка', equipment: 'Свой вес', movement_filter_type: 'Удержание' }], 1, null);
assert.deepEqual([weightFieldName(plank), amountFieldName(plank)], ['Доп. вес, кг', 'Секунды']);
assert.throws(() => completedAdditionsPayload([plank], {}), /нет ни одного подхода с временем/);

const ui = readFileSync('src/components/CompletedWorkoutEditor.jsx', 'utf8');
const css = readFileSync('src/program-ui-refresh.css', 'utf8');
assert.match(ui, /type="checkbox" checked=\{Boolean\(drafts\[set\.id\]\?\.completed\)\}/);
assert.match(ui, /onChange=\{event => change\(set\.id, 'completed', event\.target\.checked\)\}/);
assert.match(ui, /exercises\.filter\(exercise => exercise\.sets\.length\)/);
assert.match(ui, /prepareCompletedSetUpdate\(set, drafts\[set\.id\], exercise\)/);
assert.match(ui, /updatePerformedSet\(change\.id, change\.values\)/);
assert.match(ui, /await onReload\(\)/);
assert.doesNotMatch(ui, /completed: Boolean\(reps\)/);
assert.match(css, /\.completed-editor-set \.completed-editor-completion input\[type="checkbox"\]/);
console.log('Retrospective workout editor completion tests passed.');
