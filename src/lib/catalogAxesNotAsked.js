import { LIMB_SPLITS } from './exerciseLimbSplit.js';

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
// Issue #234: the eight pull-ups with a belt or a band have such an axis too («Отягощение: пояс с
// отягощением», «Поддержка: резиновая лента»): the name of the exercise already says it. They follow
// the `always` rule; the tag of the belt or the band stays in the card's line of tags.
// Issue #239 (`exerciseLimbSplit.js`): how many arms or legs work is no setting. A card that asked it
// is always done with both, its pair «… в одну руку» / «… на одной ноге» with one; the axis is shown
// and asked on neither. The four rows of the back keep the grip widths of their «Руки и хват» axis as
// a choice («Ширина хвата»), `without` the option of one arm.
const BELT = { settings: ['Отягощение'], always: { 'Отягощение': 'пояс с отягощением' } };
const BAND = { settings: ['Поддержка'], always: { 'Поддержка': 'резиновая лента' } };
const HANDLE = { title: 'Рукоять', options: { 'штанга': 'прямая', 'гантели': 'одиночная' } };
const WIDTHS = (both) => ({ title: 'Ширина хвата', options: Object.fromEntries(both.map((label) => [label, label.replace(/^двумя руками · /, '')])) });
const LIMB_CARDS = LIMB_SPLITS.flatMap((split) => {
  const widths = split.both.length > 1;
  const also = split.also ?? {};
  return [
    widths
      ? { key: split.key, id: split.id, settings: [], without: { [split.axis]: [split.one] }, shownAs: { [split.axis]: WIDTHS(split.both) } }
      : { key: split.key, id: split.id, settings: [split.axis], always: { [split.axis]: split.both[0] } },
    { key: split.pair.key, id: split.pair.id, settings: [split.axis, ...Object.keys(also)], always: { [split.axis]: split.one, ...also } },
  ];
});
const SEEN_CARDS = [
  // #366: keep the original render coordinates and the remaining option's technique.
  { key: 'rebuild_legs_108', id: 'fe8fd663-15eb-42d7-b8b4-e48f204f9e2f', settings: ['Вес'], always: { 'Вес': 'тренажёр' } },
  { key: 'rebuild_shoulders_58', id: '8689d5a1-7e50-4bc2-98e5-346f2e5c985d', settings: ['Оборудование'], always: { 'Оборудование': 'Гантели' } },
  { key: 'rebuild_arms_40', id: '753fb4fa-d3cf-4f6d-991c-a12532da8c40', settings: ['Инвентарь по источнику'], shownAs: { 'Инвентарь по источнику': HANDLE } },
  { key: 'rebuild_arms_46', id: '5ca3d188-f9e8-4321-9767-5297dbf2c06b', settings: ['Инвентарь по источнику'], shownAs: { 'Инвентарь по источнику': HANDLE } },
  { key: 'rebuild_arms_50', id: 'c25173dd-9b0f-4b01-9027-cd8382d99c56', settings: ['Хват'], always: { 'Хват': 'прямой' } },
  { key: 'rebuild_arms_53', id: '92be4c0b-731f-4ba5-9a22-4a6fa9391cc7', settings: ['Оборудование'], always: { 'Оборудование': 'тренажёр для хвата (указано для двух рук)' } },
  { key: 'rebuild_legs_13', id: '0fc5b889-a9b7-4551-bb6a-1f32daaa9bef', settings: ['Постановка ног'], always: { 'Постановка ног': 'на ширине плеч' } },
  { key: 'rebuild_back_6', id: 'cf332a71-8894-433c-bab8-f84b4f5fade5', ...BELT },
  { key: 'rebuild_back_7', id: '5d717e26-06dd-4c32-95aa-6464da0f1680', ...BELT },
  { key: 'rebuild_back_8', id: '2a42ab6f-2b50-42af-96b8-02c0e9fec9d1', ...BELT },
  { key: 'rebuild_back_9', id: 'e20f1178-2d32-47a6-9885-8d5afbb2a098', ...BELT },
  { key: 'rebuild_back_10', id: '7304353f-0b09-4230-8408-c054d933ea9d', ...BAND },
  { key: 'rebuild_back_11', id: '51932f26-7c42-4d4f-81c4-be6ddebec462', ...BAND },
  { key: 'rebuild_back_12', id: '237c4774-0aba-4edc-82f9-0cbe0a4e6b1a', ...BAND },
  { key: 'rebuild_back_13', id: '2cdad8df-0e0f-4f9c-b55d-bf082c0820a5', ...BAND },
  { key: 'rebuild_shoulders_13', id: '2eb95821-34de-4eff-af59-c5a788cc195d', settings: ['Положение тела'], first: { 'Положение тела': 'стоя' } },
];
// A card can be in both lists («Сжатие кисти»): its rules add up.
const merged = new Map();
for (const card of [...SEEN_CARDS, ...LIMB_CARDS]) {
  const known = merged.get(card.key);
  merged.set(card.key, known ? {
    ...known, settings: [...new Set([...known.settings, ...card.settings])], always: { ...known.always, ...card.always },
    shownAs: { ...known.shownAs, ...card.shownAs }, first: { ...known.first, ...card.first }, without: { ...known.without, ...card.without },
  } : card);
}
// The pair of a card that had a rule of its own keeps that rule (it is a copy of the card).
for (const split of LIMB_SPLITS) {
  const seen = SEEN_CARDS.find((card) => card.key === split.key), pair = merged.get(split.pair.key);
  if (seen) merged.set(split.pair.key, { ...pair, settings: [...new Set([...seen.settings, ...pair.settings])], always: { ...seen.always, ...pair.always }, shownAs: seen.shownAs, first: seen.first });
}
const CARDS = [...merged.values()];
const NONE = Object.freeze({});
const NO_RULE = Object.freeze({ always: NONE, shownAs: NONE, first: NONE, without: NONE });
const rules = CARDS.map((card) => [card, Object.freeze({ always: Object.freeze(card.always ?? {}), shownAs: Object.freeze(card.shownAs ?? {}), first: Object.freeze(card.first ?? {}), without: Object.freeze(card.without ?? {}) })]);
const byKey = new Map(rules.map(([card, rule]) => [card.key, rule]));
const byId = new Map(rules.map(([card, rule]) => [card.id, rule]));

// Catalog key -> the labels of the axes «Настройки выполнения» do not ask.
export const AXES_NOT_ASKED = Object.freeze(Object.fromEntries(CARDS.map((card) => [card.key, Object.freeze([...card.settings])])));
// Catalog key -> the labels of the one-option axes the card is shown without.
export const AXES_ALWAYS = Object.freeze(Object.fromEntries(CARDS.filter((card) => card.always).map((card) => [card.key, Object.freeze(Object.keys(card.always))])));
export const AXES_NOT_ASKED_IDS = Object.freeze(Object.fromEntries(CARDS.map((card) => [card.key, card.id])));

// How a card of the shared base shows its axes: `{ always, shownAs, first, without }`; empty for any other exercise.
export function axisRulesOf(exercise) {
  if (!exercise || exercise.owner_id) return NO_RULE;
  return byKey.get(exercise.canonical_key ?? exercise.canonicalKey)
    ?? byId.get(String(exercise.linkedExerciseId ?? exercise.exercise_id ?? exercise.exerciseId ?? exercise.id ?? ''))
    ?? NO_RULE;
}
// `{ axis label: the one option }` of the axes the card is shown without.
export const axesAlwaysOf = (exercise) => axisRulesOf(exercise).always;
