// Issue #283: six cards of the rebuilt base have an axis in the sheet that reads wrong (one option only,
// a note of the source, positions the name does not start from). The owner asked to take them out of
// «Настройки выполнения», then off the information screen, and then said nothing may be lost: no
// variation and no animation. So a one-option axis is no switch (its clip and text stay with the card),
// a real choice under a wrong name keeps its switch under a true one, and a card opens with the option
// its name says. Every clip drawn for these cards is still shown by some choice.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { AXES_NOT_ASKED, AXES_ALWAYS, AXES_NOT_ASKED_IDS, axisRulesOf, axesAlwaysOf } from '../src/lib/catalogAxesNotAsked.js';
import { AXES_NOT_ASKED as settingsList, settingFieldsFor, catalogVariationFields, catalogVariationAxesOf } from '../src/lib/executionSettingFields.js';
import { normalizedVariationAxes, defaultVariationSelection, variationPresentation, exerciseTechniqueText } from '../src/lib/exerciseVariationSelection.js';
import { exerciseAnimationFile } from '../src/lib/exerciseAnimations.js';
import { EXERCISE_ANIMATION_BINDINGS } from '../src/lib/exerciseAnimationBindings.js';
import { EXERCISE_ANIMATION_AVAILABLE } from '../src/lib/exerciseAnimationManifest.js';

// Windows checkouts get CRLF: the matches below are written with \n.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// --- The rebuilt base as the sheet snapshots in the repository have it.
const dir = 'data/exercise-catalog';
const cards = new Map();
for (const file of readdirSync(dir).filter((name) => /^rebuilt-.*-from-sheet\.json$/.test(name))) {
  const sheet = JSON.parse(read(`${dir}/${file}`));
  for (const card of sheet.exercises ?? sheet) cards.set(card.canonical_key, { ...card, source_sheet: sheet.source_sheet, technique: card.description });
}
assert.ok(cards.size >= 340, 'the five sheets of the rebuilt base');
const labelOf = (option) => option.label ?? option;
const sheetAxes = (card) => card.variation_axes.map((axis) => [axis.label, axis.options.map(labelOf)]);
const shownAxes = (card) => normalizedVariationAxes(card).map((axis) => [axis.title ?? axis.label, axis.options.map((option) => option.title ?? option.label)]);
const asked = (card) => settingFieldsFor({ canonicalKey: card.canonical_key, muscleGroup: card.muscle_group ?? 'Руки', variationAxes: catalogVariationAxesOf(card), equipment: card.equipment, name: card.name });
// The live base (the snapshot of 2026-12-17): id -> [catalog number, name]; the clips are bound by both.
const live = JSON.parse(read('tests/fixtures/exercise-predecessors-catalog.json')).current;
const bindingOf = (id) => Object.entries(EXERCISE_ANIMATION_BINDINGS).find(([, binding]) => binding.uuid === id);

// --- The six cards she saw. `sheet`: the axes of the sheet. `shown`: what the information screen shows.
// `settings`: what «Настройки выполнения» ask. `opens`: the clip the card opens with.
const EXPECTED = {
  rebuild_arms_40: { name: 'Сгибания запястий стоя в кроссовере',
    sheet: [['Положение рук', ['перед собой', 'за спиной', 'с опорой предплечья']], ['Инвентарь по источнику', ['штанга', 'гантели']]],
    shown: [['Положение рук', ['перед собой', 'за спиной', 'с опорой предплечья']], ['Рукоять', ['прямая', 'одиночная']]],
    settings: ['Положение рук'], opens: 'arms-39-0-0' },
  rebuild_arms_46: { name: 'Разгибания запястий стоя в кроссовере',
    sheet: [['Инвентарь по источнику', ['штанга', 'гантели']]],
    shown: [['Рукоять', ['прямая', 'одиночная']]],
    settings: [], opens: 'arms-45-0' },
  rebuild_arms_50: { name: 'Разгибания запястий с гантелью одной рукой',
    sheet: [['Хват', ['прямой']]], shown: [], settings: [], opens: 'arms-49-0', always: ['Хват', 'прямой'] },
  rebuild_arms_53: { name: 'Сжатие кисти',
    sheet: [['Количество рук', ['две', 'одна']], ['Оборудование', ['тренажёр для хвата (указано для двух рук)']]],
    shown: [['Количество рук', ['две', 'одна']]],
    settings: ['Количество рук'], opens: 'arms-52-0-0', always: ['Оборудование', 'тренажёр для хвата (указано для двух рук)'] },
  rebuild_legs_13: { name: 'Приседания на BOSU',
    sheet: [['Постановка ног', ['на ширине плеч']], ['Отягощение', ['штанга', 'гиря', 'без отягощения']]],
    shown: [['Отягощение', ['штанга', 'гиря', 'без отягощения']]],
    settings: ['Отягощение'], opens: '13-0-0', always: ['Постановка ног', 'на ширине плеч'] },
  rebuild_shoulders_13: { name: 'Жим лэндмайна стоя в одну руку',
    sheet: [['Положение тела', ['на обоих коленях', 'на одном колене', 'стоя']]],
    shown: [['Положение тела', ['стоя', 'на обоих коленях', 'на одном колене']]],
    settings: [], opens: 'shoulders-14-2' },
};
assert.deepEqual(Object.keys(AXES_NOT_ASKED).sort(), Object.keys(EXPECTED).sort());
assert.equal(settingsList, AXES_NOT_ASKED, 'the settings read the same list');
assert.deepEqual(Object.keys(AXES_ALWAYS).sort(), ['rebuild_arms_50', 'rebuild_arms_53', 'rebuild_legs_13']);

for (const [key, expected] of Object.entries(EXPECTED)) {
  const card = cards.get(key), id = AXES_NOT_ASKED_IDS[key], name = expected.name;
  assert.ok(card, key);
  assert.equal(card.name, name);
  assert.equal(live[id]?.[1], name, `${key}: the id is the card's in the live base`);
  // The sheet is as she saw it: when she corrects it, the entry of this card is dead and must go.
  assert.deepEqual(sheetAxes(card), expected.sheet, name);

  // --- The card is known by its catalog key (the catalog, a program) or by its id (a workout's row).
  const [number, binding] = bindingOf(id);
  assert.equal(Number(number), live[id][0], `${name}: its clips are bound by the catalog number of the live base`);
  const byKey = { ...card, id, catalog_number: Number(number) };
  const byId = { id, name, variation_axes: card.variation_axes, source_sheet: card.source_sheet, technique: card.technique, description: card.description };
  const inWorkout = { ...byId, id: 'row-of-a-workout', linkedExerciseId: id };
  const views = [byKey, byId, inWorkout];

  // --- The information screen.
  for (const seen of views) {
    assert.deepEqual(shownAxes(seen), expected.shown, name);
    const selection = defaultVariationSelection(seen);
    const variation = variationPresentation(seen, selection);
    assert.equal(variation.hasVariation, expected.shown.length > 0, `${name}: «Вариации» only with a switch`);
    assert.equal(variation.isAlternate, false, `${name}: opens with its own way of doing`);
    // What the card opens with, in both themes.
    for (const theme of ['light', 'dark']) assert.equal(exerciseAnimationFile(seen, variation.selection, theme), `${expected.opens}-${theme}.webp`, name);
    // No name of the sheet's note is read from the screen.
    assert.ok(!variation.summary.includes('Инвентарь по источнику') && !/штанга|гантели/.test(key.startsWith('rebuild_arms_4') ? variation.summary : ''), name);
  }
  // The switches follow the labels of the sheet underneath: a workout's settings and the clips match by them.
  assert.deepEqual(normalizedVariationAxes(byKey).map((axis) => axis.label), expected.sheet.map(([label]) => label).filter((label) => label !== expected.always?.[0]), name);
  assert.equal(catalogVariationFields(normalizedVariationAxes(byKey)).length, expected.shown.length, name);

  // --- Nothing is lost: every clip drawn for the card is shown by a choice of the screen, one clip a choice.
  const drawn = [...EXERCISE_ANIMATION_AVAILABLE].filter((stem) => stem === binding.assetKey || stem.startsWith(binding.assetKey + '-'));
  const choices = normalizedVariationAxes(byKey).reduce((all, axis) => all.flatMap((head) => axis.options.map((option) => [...head, option.label])), [[]]);
  for (const seen of views) {
    const reached = choices.map((choice) => exerciseAnimationFile(seen, choice, 'light'));
    assert.ok(reached.every(Boolean), `${name}: every choice shows a clip`);
    assert.deepEqual(reached.map((file) => file.replace(/-light\.webp$/, '')).sort(), [...drawn].sort(), `${name}: every drawn clip is shown`);
  }
  // And every option of the sheet is still a choice, but a one-option axis: that one is always on.
  const shownOptions = normalizedVariationAxes(byKey).flatMap((axis) => axis.options.map((option) => `${axis.label}/${option.label}`));
  const sheetOptions = expected.sheet.flatMap(([label, options]) => options.map((option) => `${label}/${option}`));
  assert.deepEqual([...shownOptions].sort(), sheetOptions.filter((item) => item !== (expected.always ?? []).join('/')).sort(), name);

  // --- The technique. Every option that is shown has its own text of the sheet.
  normalizedVariationAxes(byKey).forEach((axis, axisIndex) => {
    for (const option of axis.options) {
      const selection = defaultVariationSelection(byKey);
      selection[axisIndex] = option.label;
      const raw = card.variation_axes.find((item) => item.label === axis.label).options.find((item) => labelOf(item) === option.label);
      assert.equal(exerciseTechniqueText(byKey, variationPresentation(byKey, selection), axisIndex), raw.technique_full, `${name}: ${axis.label} — ${option.label}`);
    }
  });
  // A one-option axis: the card is always done so, its text is what the card opens with (no tap yet).
  for (const seen of views) {
    const opening = exerciseTechniqueText(seen, variationPresentation(seen, defaultVariationSelection(seen)), null);
    if (expected.always) {
      const [label, option] = expected.always;
      assert.deepEqual(axesAlwaysOf(seen), { [label]: option }, name);
      const raw = card.variation_axes.find((item) => item.label === label).options.find((item) => labelOf(item) === option);
      assert.ok(raw.technique_full.startsWith('1. '));
      assert.equal(opening, raw.technique_full, `${name}: opens with the technique of «${option}»`);
    } else {
      assert.deepEqual(axesAlwaysOf(seen), {}, name);
      const first = normalizedVariationAxes(seen)[0].options[0];
      assert.equal(opening, first.technique_full, `${name}: opens with the technique of its first choice`);
    }
  }

  // --- «Настройки выполнения» ask what was agreed in #309; a card with nothing left has no «как выполняю» line.
  const fields = asked(card);
  assert.deepEqual(fields.definitions.map((definition) => definition.label), expected.settings, name);
  assert.deepEqual(fields.exercise, fields.definitions.map((definition) => definition.field), name);
}

// «Жим лэндмайна стоя» opens standing; the knees are one tap away with their own clips.
const landmine = { ...cards.get('rebuild_shoulders_13'), id: AXES_NOT_ASKED_IDS.rebuild_shoulders_13 };
assert.deepEqual(defaultVariationSelection(landmine), ['стоя']);
assert.equal(exerciseAnimationFile(landmine, ['на обоих коленях'], 'light'), 'shoulders-14-0-light.webp');
assert.equal(exerciseAnimationFile(landmine, ['на одном колене'], 'dark'), 'shoulders-14-1-dark.webp');
assert.equal(variationPresentation(landmine, ['на одном колене']).isAlternate, true);
// The wrist curl at the crossover: the single handle keeps its clip under its true name.
const wrist = { ...cards.get('rebuild_arms_40'), id: AXES_NOT_ASKED_IDS.rebuild_arms_40 };
assert.equal(variationPresentation(wrist, ['за спиной', 'гантели']).summary, 'Положение рук — за спиной; Рукоять — одиночная');
assert.equal(exerciseAnimationFile(wrist, ['за спиной', 'гантели'], 'light'), 'arms-39-1-1-light.webp');
// The name is the sheet's own: its technique for «штанга» and «гантели» speaks of these handles.
const handleText = (option) => cards.get('rebuild_arms_40').variation_axes[1].options.find((item) => item.label === option).technique_full;
assert.match(handleText('штанга'), /прямую длинную рукоять/);
assert.match(handleText('гантели'), /одиночные рукояти/);

// --- Every other card of the rebuilt base shows and asks every axis of its sheet, as before.
let untouched = 0;
for (const card of cards.values()) {
  if (card.canonical_key in AXES_NOT_ASKED) continue;
  const axes = sheetAxes(card).filter(([, options]) => options.length);
  assert.deepEqual(shownAxes(card), axes, card.name);
  assert.deepEqual(asked(card).definitions.map((definition) => definition.label), axes.map(([label]) => label), card.name);
  assert.deepEqual(axisRulesOf(card), { always: {}, shownAs: {}, first: {} }, card.name);
  untouched += 1;
}
assert.equal(untouched, cards.size - 6);
// A user's own exercise keeps its axes, whatever key or id a copy of a card carries.
const own = [{ label: 'Хват', options: ['прямой'] }];
assert.deepEqual(shownAxes({ owner_id: 'me', canonical_key: 'rebuild_arms_50', id: AXES_NOT_ASKED_IDS.rebuild_arms_50, variation_axes: own }), [['Хват', ['прямой']]]);
assert.deepEqual(settingFieldsFor({ muscleGroup: 'Руки', variationAxes: own }).exercise, ['grip_type_setting']);
assert.deepEqual(axesAlwaysOf(null), {});
assert.deepEqual(axesAlwaysOf({ id: 'unknown', variation_axes: own }), {});
// Without a card's rule the opening text is the first choice's, as it always was.
const plain = [...cards.values()].find((card) => !(card.canonical_key in AXES_NOT_ASKED) && card.variation_axes.length);
assert.equal(exerciseTechniqueText(plain, variationPresentation(plain, defaultVariationSelection(plain)), null),
  exerciseTechniqueText(plain, variationPresentation(plain, defaultVariationSelection(plain)), 0));

// --- The screen: names to show, the first choice by the switches shown, the opening technique.
const details = read('src/components/ExerciseDetailsContent.jsx');
assert.match(details, /const fields=catalogVariationFields\(normalizedVariationAxes\(exercise\)\);/);
assert.match(details, /<strong>\{axis\.title \?\? axis\.label\}<\/strong>/);
assert.match(details, /\}\}>\{option\.title \?\? option\.label\}<\/button>/);
assert.match(details, /const \[activeTechniqueAxisIndex, setActiveTechniqueAxisIndex\] = useState\(null\);/);
assert.match(details, /setSelection\(initialSelection\(exercise\)\);\s*setActiveTechniqueAxisIndex\(null\);/);
// The switch still selects by the label of the sheet.
assert.match(details, /next\[axisIndex\] = option\.label;/);

console.log('catalog axes not asked: ok');
