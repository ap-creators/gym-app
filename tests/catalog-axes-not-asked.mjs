// Issue #283: six cards of the rebuilt base have an axis in the sheet that is nothing to set before a
// set (one option only, a note of the source, positions the name rules out). The owner saw each and
// asked to take them out of «Настройки выполнения»; the information screen keeps the axis.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { AXES_NOT_ASKED, settingFieldsFor, catalogVariationFields, catalogVariationAxesOf } from '../src/lib/executionSettingFields.js';
import { normalizedVariationAxes, defaultVariationSelection } from '../src/lib/exerciseVariationSelection.js';

// --- The rebuilt base as the sheet snapshots in the repository have it.
const dir = 'data/exercise-catalog';
const cards = new Map();
for (const file of readdirSync(dir).filter((name) => /^rebuilt-.*-from-sheet\.json$/.test(name))) {
  const sheet = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'));
  for (const card of sheet.exercises ?? sheet) cards.set(card.canonical_key, card);
}
assert.ok(cards.size >= 340, 'the five sheets of the rebuilt base');
const labelsOf = (card) => normalizedVariationAxes(card).map((axis) => axis.label);
const asked = (card) => settingFieldsFor({ canonicalKey: card.canonical_key, muscleGroup: card.muscle_group ?? 'Руки', variationAxes: catalogVariationAxesOf(card), equipment: card.equipment, name: card.name });

// --- The list is the six cards she saw, by name, each with the axis the sheet still has.
const EXPECTED = {
  rebuild_arms_40: ['Сгибания запястий стоя в кроссовере', ['Инвентарь по источнику'], ['Положение рук']],
  rebuild_arms_46: ['Разгибания запястий стоя в кроссовере', ['Инвентарь по источнику'], []],
  rebuild_arms_50: ['Разгибания запястий с гантелью одной рукой', ['Хват'], []],
  rebuild_arms_53: ['Сжатие кисти', ['Оборудование'], ['Количество рук']],
  rebuild_legs_13: ['Приседания на BOSU', ['Постановка ног'], ['Отягощение']],
  rebuild_shoulders_13: ['Жим лэндмайна стоя в одну руку', ['Положение тела'], []],
};
assert.deepEqual(Object.keys(AXES_NOT_ASKED).sort(), Object.keys(EXPECTED).sort());
for (const [key, [name, gone, left]] of Object.entries(EXPECTED)) {
  const card = cards.get(key);
  assert.ok(card, key);
  assert.equal(card.name, name);
  assert.deepEqual(AXES_NOT_ASKED[key], gone, name);
  // The axis is still in the sheet: when she corrects the sheet this line is dead and must go.
  for (const label of gone) assert.ok(labelsOf(card).includes(label), `«${name}» has the axis «${label}» in the sheet`);
  assert.deepEqual(labelsOf(card).filter((label) => !gone.includes(label)), left, name);
  // «Настройки выполнения» ask only what is left; a card with nothing left has no «как выполняю» line.
  const fields = asked(card);
  assert.deepEqual(fields.definitions.map((definition) => definition.label), left, name);
  assert.equal(fields.exercise.length, left.length, name);
  assert.deepEqual(fields.exercise, fields.definitions.map((definition) => definition.field), name);
  // The information screen keeps every axis: its switches, descriptions and animations follow the sheet.
  assert.equal(catalogVariationFields(card.variation_axes).length, labelsOf(card).length, name);
  assert.equal(defaultVariationSelection(card).length, labelsOf(card).length, name);
}
// What she saw as the fault: one option only, the note of the source, the knees of a standing press.
const optionsOf = (key, label) => normalizedVariationAxes(cards.get(key)).find((axis) => axis.label === label).options.map((option) => option.label);
for (const [key, label] of [['rebuild_arms_50', 'Хват'], ['rebuild_arms_53', 'Оборудование'], ['rebuild_legs_13', 'Постановка ног']]) {
  assert.equal(optionsOf(key, label).length, 1, `${key}: nothing to choose`);
}
assert.deepEqual(optionsOf('rebuild_arms_40', 'Инвентарь по источнику'), optionsOf('rebuild_arms_46', 'Инвентарь по источнику'));
assert.ok(optionsOf('rebuild_shoulders_13', 'Положение тела').some((option) => /колен/i.test(option)));

// --- Every other card of the rebuilt base asks every axis of its sheet, as before.
let untouched = 0;
for (const card of cards.values()) {
  if (card.canonical_key in AXES_NOT_ASKED) continue;
  assert.deepEqual(asked(card).definitions.map((definition) => definition.label), labelsOf(card), card.name);
  untouched += 1;
}
assert.equal(untouched, cards.size - 6);
// The axis is left out by the card's key, not by its label: the same label elsewhere stays.
const sameLabel = [...cards.values()].find((card) => !(card.canonical_key in AXES_NOT_ASKED) && labelsOf(card).includes('Хват'));
assert.ok(sameLabel && asked(sameLabel).exercise.includes('grip_type_setting'), '«Хват» of another card is asked');
// A user's own exercise with such an axis, and a card without a key, keep it.
const own = [{ label: 'Хват', options: ['прямой'] }];
assert.deepEqual(settingFieldsFor({ muscleGroup: 'Руки', variationAxes: own }).exercise, ['grip_type_setting']);
assert.deepEqual(settingFieldsFor({ canonicalKey: 'rebuild_arms_50', muscleGroup: 'Руки', variationAxes: own }).exercise, []);

console.log('catalog axes not asked: ok');
