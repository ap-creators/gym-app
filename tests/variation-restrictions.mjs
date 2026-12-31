// #366. Apply the agreed catalog changes to test copies only. Never rewrite a saved workout.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { EXERCISE_ANIMATION_DIR, exerciseAnimationFile } from '../src/lib/exerciseAnimations.js';
import { defaultVariationSelection, variationPresentation, exerciseEquipmentTags, exerciseTechniqueText } from '../src/lib/exerciseVariationSelection.js';
import { availableSettingFields, catalogSettingValues, compatibleSettings, settingFieldsFor } from '../src/lib/executionSettingFields.js';
import { configurationKey, parseConfigurationKey, variationField } from '../src/lib/exerciseConfiguration.js';
import { rememberedExecution, startingSettings } from '../src/lib/executionMemory.js';
import { historyExerciseKeys, exerciseKeysServedBy } from '../src/lib/exercisePredecessors.js';
import { buildHistoryRows } from '../src/lib/exerciseHistoryTable.js';
import { IMPLEMENT_FIELD, chosenImplement, shownImplementSettings, withImplementSetting } from '../src/lib/exerciseImplements.js';

const read = file => JSON.parse(readFileSync(file, 'utf8'));
const legs = read('data/exercise-catalog/rebuilt-legs-from-sheet.json');
const leg = source => ({ ...legs.exercises.find(card => card.source_row === source), source_sheet:legs.source_sheet });
const fieldsOf = card => settingFieldsFor({ canonicalKey:card.canonical_key, exerciseId:card.id, variationAxes:card.variation_axes });
function checkMedia(card, selection, stem) {
  for (const theme of ['light', 'dark']) {
    const file = exerciseAnimationFile(card, selection, theme);
    assert.equal(file, stem && stem + '-' + theme + '.webp');
    if (file) assert.ok(existsSync('public/' + EXERCISE_ANIMATION_DIR + file), file);
  }
}

// A program, a remembered workout and a historical set retain the values supplied when recorded.
function checkSaved(card, settings, expected) {
  const saved = Object.freeze({ ...settings });
  const key = configurationKey(saved);
  const last = rememberedExecution([{ sameWorkout:true, configuration:saved }], { standalone:false });
  for (const current of [saved, startingSettings({ card:saved, plan:saved, remembered:last.settings }), parseConfigurationKey(key)]) {
    assert.deepEqual(catalogSettingValues(current, fieldsOf(card).definitions), expected);
    assert.equal(configurationKey(current), key);
    for (const [field, value] of Object.entries(settings)) assert.equal(current[field], value);
  }
}

const cached = { ...leg(53), catalog_number:52, id:'30d59311-715b-486f-bac4-31eca74ad85b' };
const deadlift = structuredClone(cached);
const [grip, load] = deadlift.variation_axes;
const [direct, mixed] = ['Прямой хват', 'Разнохват'];
const gripField = 'grip_type_setting', loadField = variationField('Отягощение');
grip.options.find(option => option.label === mixed).requires = { 'Отягощение':['штанга','трап-гриф'] };
const fields = fieldsOf(deadlift);
const shown = withImplementSetting(deadlift, fields).definitions;
const removed = [];
assert.deepEqual(load.options.map(option => option.label), ['штанга','трап-гриф','гантели','гиря']);
assert.deepEqual(defaultVariationSelection(deadlift), [direct, 'штанга']);
for (const [index, { label }] of load.options.entries()) {
  const grips = index < 2 ? [direct, mixed] : [direct];
  for (const [kind, choice] of [direct, mixed].entries()) {
    const valid = grips.includes(choice);
    const selection = [choice, label];
    const preview = variationPresentation(deadlift, selection);
    if (preview.selection[0] !== choice) removed.push([deadlift.catalog_number, choice, label]);
    assert.deepEqual(preview.axes[0].options.map(option => option.label), grips);
    assert.deepEqual(preview.selection, [valid ? choice : direct, label]);
    assert.equal(exerciseTechniqueText(deadlift, preview, 1), load.options[index].technique_full.trim());
    if (index > 0) assert.equal(exerciseTechniqueText(deadlift, preview, null), load.options[index].technique_full.trim());
    // Both legal mixed grips have approved clips, including the trap bar.
    const stem = '53-' + kind + '-' + index;
    checkMedia(deadlift, selection, valid ? stem : null);
    checkMedia(deadlift, preview.selection, valid ? stem : '53-0-' + index);
    const stored = { [gripField]:choice, [loadField]:label };
    const expected = { ...stored, [gripField]:valid ? choice : null };
    checkSaved(deadlift, stored, expected);
    const draft = shownImplementSettings(deadlift, stored);
    assert.equal(draft[IMPLEMENT_FIELD], label);
    assert.deepEqual(chosenImplement(deadlift, draft), { choice:null, settings:expected });
    assert.deepEqual(availableSettingFields(shown, draft).find(d => d.field === gripField).options, grips);
    assert.deepEqual(chosenImplement(deadlift, compatibleSettings(draft, shown)), { choice:null, settings:expected });
  }
}
// A cached catalog row and an open workout may predate the new requires field.
// Check the catalog key, the linked UUID alone, and the original string option format.
const cachedBefore = structuredClone(cached);
for (const old of [cached, { ...cached, id:undefined }, { ...cached, canonical_key:undefined },
  { ...cached, variation_axes:cached.variation_axes.map(a => ({ label:a.label, options:a.options.map(o => o.label) })) }]) {
  const savedFields = fieldsOf(old);
  const editor = withImplementSetting(old, savedFields).definitions;
  for (const [i, { label }] of load.options.entries()) {
    const stored = { [gripField]:mixed, [loadField]:label };
    const projected = catalogSettingValues(stored, savedFields.definitions);
    assert.equal(projected[gripField], i < 2 ? mixed : null);
    assert.deepEqual(variationPresentation(old, [mixed, label]).selection, [i < 2 ? mixed : direct, label]);
    const draft = { [gripField]:mixed, [IMPLEMENT_FIELD]:label };
    assert.deepEqual(chosenImplement(old, draft).settings, projected);
    assert.equal(availableSettingFields(editor, draft).find(d => d.field === gripField).options.includes(mixed), i < 2);
  }
}
assert.deepEqual(cached, cachedBefore);
assert.deepEqual(variationPresentation({ ...cached, owner_id:'user' }, [mixed, 'гиря']).selection, [mixed, 'гиря']);
const smith = chosenImplement(deadlift, { [gripField]:mixed, [IMPLEMENT_FIELD]:'тренажёр Смита' });
assert.equal(smith.choice.number, 53, 'switching to a separate member of the family still works');
assert.equal(catalogSettingValues({ [gripField]:'разнохват', [loadField]:'Гантели' }, fields.definitions)[gripField], null);
const changed = compatibleSettings({ [gripField]:mixed, [IMPLEMENT_FIELD]:'гиря' }, shown);
assert.equal(compatibleSettings({ ...changed, [IMPLEMENT_FIELD]:'штанга' }, shown)[gripField], null);
// A condition is enforced even if a matching file exists in the manifest.
const stricter = structuredClone(deadlift);
stricter.variation_axes[0].options[1].requires = { 'Отягощение':['трап-гриф'] };
checkMedia(stricter, [mixed, 'штанга'], null);

// The original render coordinates remain stable after removing the old options, including on
// workout rows known by id and on older cached snapshots with both options.
const shoulder = read('tests/fixtures/exercise-animation-axes.json').find(row => row.catalog_number === 283);
const around = { ...shoulder, canonical_key:'rebuild_shoulders_58', source_sheet:'Упражнения (Плечи) список',
  variation_axes:shoulder.axes.map(([label, names]) => ({ label, options:names.map(label => ({ label, equipment_tag:label, technique_full:'test ' + label })) })) };
const runner = { ...leg(108), catalog_number:107, id:'fe8fd663-15eb-42d7-b8b4-e48f204f9e2f' };
for (const [card, keep, drop, stem] of [
  [runner, 'тренажёр', 'свободное отягощение', '108-1'],
  [around, 'Гантели', 'Свой вес', 'shoulders-59'],
]) {
  const [axis] = card.variation_axes;
  const retained = axis.options.find(option => option.label === keep);
  assert.ok(axis.options.some(option => option.label === drop));
  for (const option of axis.options) {
    if (exerciseAnimationFile(card, [option.label], 'light') === null) removed.push([card.catalog_number, option.label]);
  }
  for (const options of [axis.options, [retained]]) {
    const updated = { ...card, variation_axes:[{ ...axis, options }] };
    for (const seen of [updated, { ...updated, canonical_key:undefined, catalog_number:undefined }]) {
      const current = variationPresentation(seen, []);
      assert.equal(current.hasVariation, false);
      assert.deepEqual(fieldsOf(seen).definitions, []);
      assert.ok(exerciseEquipmentTags(seen).includes(retained.equipment_tag));
      assert.equal(exerciseTechniqueText(seen, current, null), retained.technique_full.trim());
      checkMedia(seen, [], stem);
      checkMedia(seen, [keep], stem);
      checkMedia(seen, [drop], null);
      checkSaved(seen, { [variationField(axis.label)]:drop }, {});
    }
  }
  assert.equal(variationPresentation({ ...card, owner_id:'user' }, [drop]).selection[0], drop);
}
assert.deepEqual(removed, [[52, mixed, 'гантели'], [52, mixed, 'гиря'], [107, 'свободное отягощение'], [283, 'Свой вес']]);

// Past work remains linked by the same UUID, including results of predecessor cards.
for (const card of [deadlift, runner, around]) {
  const ids = historyExerciseKeys(card.id);
  assert.equal(ids[0], card.id);
  assert.ok(ids.length > 1);
  for (const id of ids) assert.ok(exerciseKeysServedBy(id).includes(card.id));
  const previous = removed.filter(([number]) => number === card.catalog_number).map(([, option, label], index) => ({
    id:'workout-' + index,
    configuration:label ? { [gripField]:option, [loadField]:label } : { [variationField(card.variation_axes[0].label)]:option },
    sets:[{ id:'set-' + index, weight:20, reps:8, completed:true, setType:'working' }],
  }));
  const rows = buildHistoryRows(previous);
  assert.deepEqual(rows.map(row => row.id), previous.map(entry => entry.id));
  assert.ok(rows.every(row => row.cells[0].value === '20' && row.cells[0].detail === '× 8'));
}
console.log('Catalog #366: choices, both themes, program settings and history passed.');
