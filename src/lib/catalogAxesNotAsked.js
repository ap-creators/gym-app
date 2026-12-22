// Issue #283: six cards of the rebuilt base have an axis in the sheet that reads wrong: one option only,
// a note of the source («Инвентарь по источнику: штанга / гантели» for an exercise at the crossover), or
// positions the name does not start from («Жим лэндмайна стоя»: on the knees first). The owner saw each
// on 2026-12-22. Her words, in order: take them out of «Настройки выполнения»; take the switches off
// the information screen too; bind the animations to the exercises another way; and then, on seeing
// that clips would become unreachable: nothing may be lost, no variation and no animation.
// So, per card:
// - `settings`: the axes «Настройки выполнения» do not ask (all six, as shipped in #309);
// - `always`: an axis with one option is no switch. The card is always done with that option: it is
//   not shown, the clip drawn for it stays bound to the exercise, and its technique is what the card
//   opens with;
// - `shownAs`: an axis that is a real choice under a wrong name keeps its switch, its clips and its
//   texts, and is shown under the name the sheet's own technique gives it («закрепите прямую длинную
//   рукоять и возьмите её двумя руками» / «одиночные рукояти»);
// - `first`: the option the card opens with, where the name of the exercise says which.
// The sheet and the database are not changed. A card is known by its catalog key, or by its id where
// the key is not loaded (a workout's row).
const HANDLE = { title: 'Рукоять', options: { 'штанга': 'прямая', 'гантели': 'одиночная' } };
const CARDS = [
  { key: 'rebuild_arms_40', id: '753fb4fa-d3cf-4f6d-991c-a12532da8c40', settings: ['Инвентарь по источнику'], shownAs: { 'Инвентарь по источнику': HANDLE } },
  { key: 'rebuild_arms_46', id: '5ca3d188-f9e8-4321-9767-5297dbf2c06b', settings: ['Инвентарь по источнику'], shownAs: { 'Инвентарь по источнику': HANDLE } },
  { key: 'rebuild_arms_50', id: 'c25173dd-9b0f-4b01-9027-cd8382d99c56', settings: ['Хват'], always: { 'Хват': 'прямой' } },
  { key: 'rebuild_arms_53', id: '92be4c0b-731f-4ba5-9a22-4a6fa9391cc7', settings: ['Оборудование'], always: { 'Оборудование': 'тренажёр для хвата (указано для двух рук)' } },
  { key: 'rebuild_legs_13', id: '0fc5b889-a9b7-4551-bb6a-1f32daaa9bef', settings: ['Постановка ног'], always: { 'Постановка ног': 'на ширине плеч' } },
  { key: 'rebuild_shoulders_13', id: '2eb95821-34de-4eff-af59-c5a788cc195d', settings: ['Положение тела'], first: { 'Положение тела': 'стоя' } },
];
const NONE = Object.freeze({});
const NO_RULE = Object.freeze({ always: NONE, shownAs: NONE, first: NONE });
const rules = CARDS.map((card) => [card, Object.freeze({ always: Object.freeze(card.always ?? {}), shownAs: Object.freeze(card.shownAs ?? {}), first: Object.freeze(card.first ?? {}) })]);
const byKey = new Map(rules.map(([card, rule]) => [card.key, rule]));
const byId = new Map(rules.map(([card, rule]) => [card.id, rule]));

// Catalog key -> the labels of the axes «Настройки выполнения» do not ask.
export const AXES_NOT_ASKED = Object.freeze(Object.fromEntries(CARDS.map((card) => [card.key, Object.freeze([...card.settings])])));
// Catalog key -> the labels of the one-option axes the card is shown without.
export const AXES_ALWAYS = Object.freeze(Object.fromEntries(CARDS.filter((card) => card.always).map((card) => [card.key, Object.freeze(Object.keys(card.always))])));
export const AXES_NOT_ASKED_IDS = Object.freeze(Object.fromEntries(CARDS.map((card) => [card.key, card.id])));

// How a card of the shared base shows its axes: `{ always, shownAs, first }`; empty for any other exercise.
export function axisRulesOf(exercise) {
  if (!exercise || exercise.owner_id) return NO_RULE;
  return byKey.get(exercise.canonical_key ?? exercise.canonicalKey)
    ?? byId.get(String(exercise.linkedExerciseId ?? exercise.exercise_id ?? exercise.exerciseId ?? exercise.id ?? ''))
    ?? NO_RULE;
}
// `{ axis label: the one option }` of the axes the card is shown without.
export const axesAlwaysOf = (exercise) => axisRulesOf(exercise).always;
