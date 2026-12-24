// Issue #189: programs built before the catalogue was rebuilt from the sheets still hold exercises of the
// previous catalogue (exercise_catalog_v2, now status 'retired'). They have no technique clip of their own.
// Each one below was matched by hand to the card of the new catalogue that is the same movement:
// `number` is its stable exercises.catalog_number, `options` the variation the old name describes
// (axis label → option label of the new card). An axis not named takes the card's first option.
// Never rebind history to these cards: the map only borrows the clip for the old record's information page.
// Old records without a counterpart (abs, burpees, farmer's walk) are listed in tests/retired-exercise-animations.mjs.
import { normalizedVariationAxes } from './exerciseVariationSelection.js';
import { LIMB_SPLITS } from './exerciseLimbSplit.js';

export const RETIRED_EXERCISE_SUCCESSORS = {
  // Legs and glutes
  '96ae0f56-01f2-486a-b2b8-ed2fa159a32d': { old: 'Приседания со штангой на спине', number: 1, options: {} },
  '732c683a-744c-4671-9b9b-6a4cd8591d08': { old: 'Фронтальные приседания со штангой', number: 2, options: {} },
  'bfbc3440-16fe-4814-af46-b81223e95820': { old: 'Приседания с гантелью у груди', number: 4, options: {} },
  'a7e43226-a21b-4c1e-bcfd-e538a12ab971': { old: 'Приседания без отягощения', number: 5, options: {} },
  '01d0cbc0-7bf6-4314-b0e6-1dd9e2535ba6': { old: 'Приседания со штангой в тренажёре Смита', number: 6, options: {} },
  'c4c9339d-e990-4d61-b085-0bb363cbfb8e': { old: 'Гакк-приседания в тренажёре', number: 9, options: {} },
  '893127f3-1878-4fca-957f-7d98602d0cf6': { old: 'Обратные выпады с гантелями', number: 20, options: { 'Поверхность': 'пол', 'Отягощение': 'гантели' } },
  '7ede4c3e-1fec-4020-bd5d-23259399d85c': { old: 'Выпады с собственным весом', number: 22, options: { 'Поверхность': 'пол', 'Отягощение': 'без отягощения' } },
  '9d259e8b-3af6-4171-8ce7-426a8e335ce1': { old: 'Выпады с гантелями на месте', number: 26, options: { 'Поверхность': 'пол', 'Отягощение': 'гантели' } },
  'e96395e9-b446-4f48-83be-c779cae898ff': { old: 'Болгарские сплит-приседания с гантелями', number: 30, options: { 'Отягощение': 'гантели' } },
  '0181b46a-b57b-4053-ac8a-9ad18aaa3af3': { old: 'Выпады с гантелями в ходьбе', number: 32, options: { 'Отягощение': 'гантели' } },
  '53ed3f17-a1b3-4979-b201-b5f088987a70': { old: 'Жим ногами в тренажёре под 45°', number: 40, options: {} },
  '2e74cb00-485e-444a-8e08-09d64f610423': { old: 'Горизонтальный жим ногами в тренажёре', number: 42, options: {} },
  'f7f081e6-75b8-420e-b0f9-880cd6b05b33': { old: 'Зашагивания на платформу с гантелями', number: 44, options: { 'Отягощение': 'гантели' } },
  '57454a7c-cb67-4531-be51-3c03d303b601': { old: 'Разгибание ног сидя в тренажёре', number: 45, options: { 'Рабочие ноги': 'две', 'Положение стоп': 'параллельно' } },
  '904cfc81-dded-4836-9ae4-078e54fe2856': { old: 'Сгибание ног сидя в тренажёре', number: 47, options: { 'Рабочие ноги': 'две', 'Положение стоп': 'параллельно' } },
  '33ca6e15-fa9c-4bfa-81d5-db177137ca04': { old: 'Сгибание ног лёжа в тренажёре', number: 48, options: { 'Рабочие ноги': 'две', 'Положение стоп': 'параллельно' } },
  '0c2279b6-97f4-4dfa-b936-80dec16a5dfc': { old: 'Становая тяга со штангой (классическая)', number: 52, options: { 'Хват': 'Прямой хват', 'Отягощение': 'штанга' } },
  'db73482b-46ac-4350-aa88-e2e5a9e9da6c': { old: 'Становая тяга со штангой (сумо)', number: 55, options: { 'Хват': 'Прямой хват' } },
  '6a2068cf-dc83-49b9-953b-8b635efc7fdd': { old: 'Становая тяга с гирей', number: 56, options: { 'Опора': 'пол' } },
  '70791438-c2e5-46c0-b7d5-e4d6d1385bd3': { old: 'Румынская тяга со штангой', number: 58, options: { 'Пятки': 'на полу', 'Хват': 'Прямой хват' } },
  '5b19df2e-bddc-4b7b-a535-136c859b20b0': { old: 'Румынская тяга с гантелями', number: 59, options: { 'Пятки': 'на полу', 'Высота опоры стоп': 'Стопы на полу' } },
  'decefed9-baaf-4cfc-b4d5-f1d658c93279': { old: 'Ягодичный мост без отягощения', number: 68, options: { 'Отягощение': 'без отягощения' } },
  'ae53f8e4-3090-43ee-81de-a1408591da36': { old: 'Ягодичный мост со штангой', number: 69, options: { 'Отягощение': 'штанга' } },
  'a76529cc-1ebe-40c0-a412-9825fc947cbe': { old: 'Ягодичный мост в тренажёре', number: 71, options: {} },
  'e7f3735c-f45f-4550-a75d-f5f1a60147d6': { old: 'Ягодичный мост на одной ноге', number: 72, options: { 'Отягощение': 'без отягощения' } },
  '6f95b938-14ed-47e4-80a9-dc59498eae6e': { old: 'Подъёмы на носки стоя с гантелями', number: 76, options: { 'Рабочие ноги': 'две', 'Высота опоры стоп': 'на полу', 'Отягощение': 'гантели' } },
  '2b61c652-28ee-406c-ad30-fe5e6d4d0745': { old: 'Подъёмы на носки стоя с собственным весом', number: 76, options: { 'Рабочие ноги': 'две', 'Высота опоры стоп': 'на полу', 'Отягощение': 'без отягощения' } },
  '0f22ef83-fb37-4976-ad5a-97695e0b2a8f': { old: 'Подъёмы на носки стоя в тренажёре', number: 77, options: { 'Рабочие ноги': 'две' } },
  'fb7023b1-bcad-46df-be0f-ae091b36d154': { old: 'Подъёмы на носки сидя в тренажёре', number: 79, options: { 'Рабочие ноги': 'две' } },
  '7bc6dc14-12ed-4dc8-b913-1d8ce6037379': { old: 'Подъёмы на носки сидя с гантелями', number: 79, options: { 'Рабочие ноги': 'две' } },
  'f0077274-4a85-43b4-835d-c25b4fc53f51': { old: 'Приведение ног сидя в тренажёре', number: 88, options: { 'Наклон корпуса': 'прямо' } },
  '91de8ad1-3d29-48f6-a1af-342f5018baac': { old: 'Отведение ног сидя в тренажёре', number: 89, options: { 'Наклон корпуса': 'прямо' } },
  '7d48a731-0376-4924-a050-25f260801a4f': { old: 'Свинг с гирей', number: 101, options: { 'Количество рук': 'две' } },
  'fd88d366-6d64-4be1-9805-2c258a3b006a': { old: 'Гиперэкстензия', number: 103, options: { 'Положение колен': 'прямые' } },
  // Chest
  '0bd546b5-298b-440c-9290-f7353d29b5f9': { old: 'Жим штанги лёжа', number: 115, options: { 'Хват': 'прямой', 'Ширина хвата': 'средний' } },
  'bcc5cf79-444e-4459-a146-34c9129f846b': { old: 'Жим штанги лёжа узким хватом', number: 115, options: { 'Хват': 'прямой', 'Ширина хвата': 'узкий' } },
  'f8e177fb-c061-47e7-9f1a-d0096f4b66b6': { old: 'Жим гантелей лёжа', number: 116, options: { 'Хват': 'прямой' } },
  '96981126-525c-4dde-8bb6-52c6c7b62024': { old: 'Жим штанги лёжа на наклонной скамье (головой вверх)', number: 125, options: {} },
  '33bb0098-d5d7-48e9-9065-ddf4b3ea78d3': { old: 'Жим гантелей лёжа на наклонной скамье (головой вверх)', number: 126, options: { 'Хват': 'прямой' } },
  'ab290a53-c870-4978-8787-fa30d5c27656': { old: 'Наклонный жим от груди в тренажёре', number: 128, options: {} },
  '2e604bd6-4829-46c5-824b-e2feb8a072fa': { old: 'Жим гантелей лёжа на наклонной скамье (головой вниз)', number: 131, options: { 'Хват': 'прямой' } },
  '38bd0bbb-151c-420f-a9d0-b339aa96660b': { old: 'Жим от груди сидя в тренажёре', number: 135, options: { 'Количество рук': 'две', 'Хват': 'прямой' } },
  '036c21c5-1a90-4197-9da8-e12ad2a897ae': { old: 'Разведение гантелей лёжа', number: 139, options: { 'Положение рук': 'слегка согнутые' } },
  'c1f299e8-eb8c-4b9e-9ecf-1d469337f597': { old: 'Разведение гантелей лёжа на наклонной скамье', number: 141, options: { 'Положение рук': 'слегка согнутые' } },
  '0dd82113-6f4f-464a-820d-50a9e61abd7b': { old: 'Сведение рук в тренажёре «Бабочка»', number: 146, options: {} },
  'c0542305-6ade-4ff0-81d4-0f0529254c71': { old: 'Сведение рук в кроссовере стоя', number: 149, options: {} },
  'aa7fa8b0-b244-4363-b427-ac91c33e6b64': { old: 'Отжимания от пола', number: 151, options: { 'Постановка рук': 'обычная', 'Нагрузка': 'свой вес' } },
  '614d26dc-f4e8-430c-9f8c-436422ab03cb': { old: 'Отжимания от пола с узкой постановкой рук', number: 151, options: { 'Постановка рук': 'узкая', 'Нагрузка': 'свой вес' } },
  '24350c95-bab9-4d7a-b786-26568958b075': { old: 'Отжимания от возвышенной опоры', number: 155, options: { 'Постановка рук': 'обычная' } },
  '4a16df16-2a7c-4473-ad89-ac5272ee918b': { old: 'Отжимания на брусьях', number: 168, options: { 'Нагрузка': 'свой вес' } },
  // Arms
  '2939954b-86a4-4b40-83f8-f87013e636a4': { old: 'Сгибание рук со штангой стоя', number: 174, options: { 'Армбластер': 'без', 'Гриф': 'прямой' } },
  '09c86bd6-8148-4e34-85bd-c09fcbcf515a': { old: 'Сгибание рук с EZ-грифом стоя', number: 174, options: { 'Армбластер': 'без', 'Гриф': 'EZ' } },
  '26d1c114-07b3-4258-8cca-b160e57c3e4e': { old: 'Сгибание рук с гантелями стоя', number: 175, options: { 'Армбластер': 'без', 'Хват': 'прямой' } },
  '97fec42d-315a-4d84-88c7-0f6f887c763c': { old: 'Молотковые сгибания с гантелями', number: 175, options: { 'Армбластер': 'без', 'Хват': 'параллельный («молот»)' } },
  '38d0ee65-70cb-4556-8442-046fcee7485d': { old: 'Сгибание рук на нижнем блоке', number: 180, options: { 'Хват': 'прямой', 'Рукоять': 'обычная' } },
  'fd875908-43ea-4404-8039-b9b68fdc3fee': { old: 'Попеременное сгибание рук с гантелями', number: 181, options: { 'Хват': 'прямой', 'Порядок': 'поочерёдно', 'Техника': 'классическая' } },
  '77a52bfd-064c-4457-a7d2-20283e05db98': { old: 'Сгибание рук на скамье Скотта с EZ-грифом', number: 187, options: { 'Гриф': 'EZ', 'Хват': 'прямой' } },
  'a173db4f-3e6c-43cb-b6a1-82c8fe36c778': { old: 'Сгибание рук в тренажёре Скотта', number: 190, options: { 'Количество рук': 'две' } },
  'daf2d79f-1765-411c-b3dd-8051eb9d4f3f': { old: 'Концентрированное сгибание руки с гантелью', number: 193, options: {} },
  'e9d1de0c-9654-4884-91a0-b92680b05126': { old: 'Разгибание руки с гантелью из-за головы', number: 195, options: { 'Количество рук': 'одна', 'Количество гантелей': 'одна' } },
  'f1145880-1e90-4b4d-b85f-6aed4fa1710d': { old: 'Разгибание руки с гантелью в наклоне', number: 196, options: { 'Количество рук': 'одна' } },
  '34d67d39-5f1a-4cd4-8c3b-0f80731f2a7d': { old: 'Разгибание рук на верхнем блоке с канатной рукоятью', number: 197, options: { 'Количество рук': 'две', 'Положение корпуса': 'прямо', 'Хват / рукоять': 'канат' } },
  '3b5250dc-eb8c-4475-858d-999f35c3a799': { old: 'Разгибание рук на верхнем блоке с прямой рукоятью', number: 197, options: { 'Количество рук': 'две', 'Положение корпуса': 'прямо', 'Хват / рукоять': 'прямой' } },
  '4e5d7836-3bbe-482c-adbf-52d899093d87': { old: 'Разгибание руки на верхнем блоке одной рукой', number: 197, options: { 'Количество рук': 'одна', 'Положение корпуса': 'прямо' } },
  '85ecc2ec-1c0f-469f-89d8-5eced43374a1': { old: 'Разгибание рук с гантелью из-за головы сидя', number: 200, options: { 'Количество рук': 'две', 'Количество гантелей': 'одна' } },
  '0ee0fc2b-1daf-4432-a394-f8449444016b': { old: 'Разгибание рук со штангой лёжа', number: 206, options: { 'Угол скамьи': 'горизонтальная', 'Гриф': 'прямой' } },
  '0bc34246-f026-481c-92cf-3517011d7195': { old: 'Разгибание рук с EZ-грифом лёжа', number: 206, options: { 'Угол скамьи': 'горизонтальная', 'Гриф': 'EZ' } },
  // Shoulders
  '2b54e2dd-f330-4fa6-8afa-a26e51bbbe36': { old: 'Жим штанги стоя', number: 226, options: { 'Положение грифа': 'перед собой' } },
  '7b554323-f07d-4df6-94c9-da5842b2dc76': { old: 'Жим гантелей стоя', number: 227, options: { 'Хват': 'прямой', 'Техника': 'классическая' } },
  'd117af6f-af63-446f-a0d1-ff6a3e3ae75f': { old: 'Жим гантелей сидя', number: 239, options: { 'Хват': 'прямой', 'Техника': 'классическая' } },
  'bc311f12-5548-4677-9a25-fb80dcc09185': { old: 'Жим Арнольда сидя', number: 241, options: { 'Траектория': 'перед собой' } },
  '93e3269a-9a13-4801-9866-7fb654d3ad41': { old: 'Жим вверх сидя в тренажёре', number: 246, options: { 'Положение спинки': 'прямо', 'Хват': 'прямой' } },
  '226be321-8e3f-4b52-8ce7-8dc024dfddc3': { old: 'Подъём гантелей через стороны стоя', number: 264, options: { 'Положение тела': 'стоя' } },
  'ba92ab87-79df-4f04-bb6f-fcca7369a0f1': { old: 'Подъём рук через стороны в тренажёре', number: 265, options: { 'Положение тела': 'сидя' } },
  '96dac21c-8758-4711-99f3-753a769ea86e': { old: 'Разведение гантелей в наклоне', number: 271, options: { 'Положение тела': 'стоя' } },
  '447b9c6d-f020-4869-bf13-e08678e76cc9': { old: 'Обратное разведение рук в тренажёре «Бабочка»', number: 272, options: {} },
  '33eaade2-3a16-4a49-ac81-94bf83f962f2': { old: 'Подъём гантелей перед собой стоя', number: 277, options: { 'Положение тела': 'стоя', 'Хват': 'прямой' } },
  // Back
  'e1a52172-52a7-4f6e-9de2-ee7a1162e1af': { old: 'Подтягивания прямым хватом', number: 285, options: { 'Ширина хвата': 'средний' } },
  '8c089ffa-a495-4cd9-87b9-240ca97beb8b': { old: 'Подтягивания обратным хватом', number: 286, options: { 'Ширина хвата': 'средний' } },
  '175cc9a7-d15f-4819-b405-daba022e6a65': { old: 'Подтягивания нейтральным хватом', number: 287, options: {} },
  '96abdb21-25dc-426d-b4eb-c0f83e2e9922': { old: 'Горизонтальные подтягивания на перекладине', number: 299, options: { 'Хват': 'прямой' } },
  '8345999a-9619-42d2-9b70-8f66dacae347': { old: 'Подтягивания с противовесом в гравитроне', number: 300, options: { 'Ширина хвата': 'средний' } },
  'db93f828-37bb-492d-b449-48bae1d6a798': { old: 'Тяга верхнего блока к груди', number: 304, options: { 'Ширина хвата': 'средний', 'Хват': 'прямой', 'Количество рук': 'две' } },
  '55cdb540-b8c4-4fe1-87fe-9bc96edb3f8d': { old: 'Горизонтальная тяга в рычажном тренажёре', number: 312, options: {} },
  'a76f5752-8e11-452d-bc9e-1e71116259e1': { old: 'Тяга штанги в наклоне', number: 314, options: { 'Хват': 'прямой' } },
  '3aebfa9a-e947-46dd-8d72-59f965884d87': { old: 'Тяга двух гантелей в наклоне', number: 318, options: {} },
  '44073924-6847-49cc-8cb4-7d86cda50a1c': { old: 'Тяга Т-грифа в наклоне', number: 320, options: {} },
  '450e241e-b93a-4b38-afef-0a8f6589c058': { old: 'Тяга Т-грифа с упором для груди', number: 322, options: {} },
  '057b4232-4702-4916-bd17-58e46e1df631': { old: 'Тяга гантели одной рукой в наклоне', number: 324, options: {} },
  '3a80ece1-6a6c-4add-ae56-ed2dc9041398': { old: 'Шраги со штангой', number: 331, options: { 'Положение грифа': 'перед собой' } },
  'a14e2f75-cfff-4f9f-a1bf-2b9a5c943db2': { old: 'Шраги с гантелями', number: 332, options: {} },
  '3b7cd8b5-7908-4cea-b5ff-e22961f0075b': { old: 'Тяга горизонтального блока сидя', number: 310, options: { 'Ширина хвата': 'средний', 'Количество рук': 'две', 'Тренажер': 'блочный тренажер' } },
};

// Issue #239: how many arms or legs work is an exercise of its own now. An old card done with one arm
// borrows the clip of the pair «… в одну руку» of its new card, not of the card itself.
const splitByNumber = new Map(LIMB_SPLITS.map(split => [split.number, split]));
export function retiredExerciseSuccessor(exercise) {
  if (!exercise || exercise.owner_id) return null;
  const successor = RETIRED_EXERCISE_SUCCESSORS[String(exercise.id ?? '')] ?? null;
  const split = successor && splitByNumber.get(successor.number);
  if (!split) return successor;
  const one = successor.options?.[split.axis] === split.one || (split.limb === 'arm' && successor.options?.['Количество рук'] === 'одна');
  return one ? { ...successor, number: split.pair.number } : successor;
}

// The selection on the new card's own axes: what the old name describes, the card's first option elsewhere.
export function successorSelection(card, options) {
  return normalizedVariationAxes(card).map(axis => {
    let choice = options?.[axis.label];
    if (axis.label === 'Руки и хват' && !choice && options?.['Количество рук'] === 'две') {
      choice = 'двумя руками · ' + options['Ширина хвата'];
    }
    return axis.options.some(option => option.label === choice) ? choice : axis.options[0].label;
  });
}
