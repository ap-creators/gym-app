// Issue #178: what an exercise is done with (a barbell, dumbbells, a Smith machine) is not a part of
// its name: it is a choice in «Настройки выполнения», next to the grip and the stance. The owner agreed
// the list of the movements on 2026-12-24.
// The base keeps a card for every implement: the clips, the technique, the machines, the measure of a
// set and the past results belong to the implement, and nothing recorded moves. The cards of one
// movement carry the same name (`name`) and are shown as one exercise; «Снаряд» goes from one card to
// another. `was`: the name the card had, so a search by it still finds the exercise.
// A member with `label` is one choice. A member with `axis` already asked its implement by an axis of
// its own («Отягощение»): each of its `options` is a choice, kept in that axis as before.
// The list is written by a script from the live base; `tests/exercise-implements.mjs` holds it to the
// catalogue.
import { variationField } from './exerciseConfiguration.js';

export const IMPLEMENT_TITLE = 'Снаряд';
// The field of the settings sheet. It is never stored: the card itself says the implement.
export const IMPLEMENT_FIELD = variationField(IMPLEMENT_TITLE);

export const IMPLEMENT_FAMILIES = Object.freeze([
  { name: "Приседания", members: [
    { key: "rebuild_legs_2", id: "63ee1d6c-a12c-4fdf-810b-fb2cf72b671b", number: 1, was: "Приседания со штангой на плечах", label: "штанга на плечах" },
    { key: "rebuild_legs_3", id: "aa41c095-dab1-4a8b-8033-467d6f19ce96", number: 2, was: "Приседания со штангой на груди", label: "штанга на груди" },
    { key: "rebuild_legs_4", id: "fed6e492-d4a2-4e8e-8974-99d01b334fee", number: 3, was: "Приседания со штангой за спиной", label: "штанга за спиной" },
    { key: "rebuild_legs_5", id: "041a73f7-b20c-4cc9-ba9d-714396dfcf9b", number: 4, was: "Приседания с гирей", label: "гиря" },
    { key: "rebuild_legs_6", id: "a12c7755-8fd0-43e9-ae83-240514e3312b", number: 5, was: "Приседания без отягощения", label: "без отягощения" },
    { key: "rebuild_legs_7", id: "1ac406e4-ee9b-4970-b1ae-a4b3ab993ded", number: 6, was: "Приседания в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Выпады назад", members: [
    { key: "rebuild_legs_21", id: "4b4ecbaf-7e69-46d7-9159-4db919c95cad", number: 20, was: "Выпады назад", axis: "Отягощение", options: ["штанга","гантели","без отягощения"] },
    { key: "rebuild_legs_22", id: "ac45241a-946b-4693-ad56-43e1ae3e7a1e", number: 21, was: "Выпады назад в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Выпады вперёд", members: [
    { key: "rebuild_legs_23", id: "0de91c17-a98b-40af-b5a4-c8c6809c1a0e", number: 22, was: "Выпады вперёд", axis: "Отягощение", options: ["штанга","гантели","без отягощения"] },
    { key: "rebuild_legs_24", id: "5d538b99-8266-498b-8898-b8151f13e37a", number: 23, was: "Выпады вперёд в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Выпады на месте", members: [
    { key: "rebuild_legs_27", id: "62fe7c32-4e02-4e53-954b-51543d8b5b14", number: 26, was: "Выпады на месте", axis: "Отягощение", options: ["штанга","гантели","без отягощения"] },
    { key: "rebuild_legs_28", id: "d726fd8f-0049-4868-ba6d-604992da551e", number: 27, was: "Выпады на месте в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Болгарские выпады", members: [
    { key: "rebuild_legs_31", id: "961d0a52-1d3d-4c22-aba3-b6dcba2f239b", number: 30, was: "Болгарские выпады", axis: "Отягощение", options: ["штанга","гантели","без отягощения"] },
    { key: "rebuild_legs_32", id: "5e68ed53-9152-4b9c-a09c-997a7cd359dd", number: 31, was: "Болгарские выпады в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Боковые выпады", members: [
    { key: "rebuild_legs_37", id: "e1d28d6f-23be-4590-965f-5819db39c3f9", number: 36, was: "Боковые выпады", axis: "Отягощение", options: ["штанга","гантели","без отягощения"] },
    { key: "rebuild_legs_38", id: "3e285e32-5e8c-4f61-9076-7ba5c7aefcb7", number: 37, was: "Боковые выпады в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Перекрёстные выпады", members: [
    { key: "rebuild_legs_39", id: "2e261a6d-e1d0-4f64-aab7-492e312ed778", number: 38, was: "Перекрёстные выпады", axis: "Отягощение", options: ["штанга","гантели","без отягощения"] },
    { key: "rebuild_legs_40", id: "95255253-faa9-4eb9-9afd-55035645a672", number: 39, was: "Перекрёстные выпады в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Становая тяга классическая", members: [
    { key: "rebuild_legs_53", id: "30d59311-715b-486f-bac4-31eca74ad85b", number: 52, was: "Становая тяга классическая", axis: "Отягощение", options: ["штанга","трап-гриф","гантели","гиря"] },
    { key: "rebuild_legs_54", id: "40e17872-8550-438b-96cf-a73e29d80969", number: 53, was: "Становая тяга классическая в тренажёре Смита", label: "тренажёр Смита" },
    { key: "rebuild_legs_55", id: "2e94ddaf-fcb4-4daf-9c87-11acfe8185c0", number: 54, was: "Становая тяга классическая в рычажном тренажёре", label: "рычажный тренажёр" },
  ] },
  { name: "Становая тяга сумо", members: [
    { key: "rebuild_legs_56", id: "615bf032-212e-477c-a4da-ece0e5649fce", number: 55, was: "Становая тяга сумо со штангой", label: "штанга" },
    { key: "rebuild_legs_57", id: "bbc65cec-379a-4460-80ae-bdf4bce9a6fc", number: 56, was: "Становая тяга сумо с гирей", label: "гиря" },
    { key: "rebuild_legs_58", id: "59d4df35-2ce3-4e14-9de8-f1cdcdbe145a", number: 57, was: "Становая тяга сумо в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Румынская тяга", members: [
    { key: "rebuild_legs_59", id: "2cc4cd9b-441f-4b9a-a497-c1aa089cec00", number: 58, was: "Румынская тяга со штангой", label: "штанга" },
    { key: "rebuild_legs_60", id: "e4cbe484-ae1b-4a75-b43d-f0c03975a021", number: 59, was: "Румынская тяга с гантелями", label: "гантели" },
    { key: "rebuild_legs_61", id: "318c22c3-5f47-4c7e-a541-27fcfe691744", number: 60, was: "Румынская тяга с гирей", label: "гиря" },
    { key: "rebuild_legs_62", id: "57cc40f1-7cf0-4d49-b00a-ec8cae04bb91", number: 61, was: "Румынская тяга с резинкой", label: "резинка" },
    { key: "rebuild_legs_64", id: "13f4cc97-caab-467b-bfaa-464b8396cb75", number: 63, was: "Румынская тяга в тренажёре Смита", label: "тренажёр Смита" },
    { key: "rebuild_legs_65", id: "8f2d758b-2cf6-45e0-882b-c5415718b2df", number: 64, was: "Румынская тяга в рычажном тренажёре", label: "рычажный тренажёр" },
  ] },
  { name: "Румынская тяга на одной ноге", members: [
    { key: "rebuild_legs_66", id: "ec021b7e-8a57-4971-bbb9-01a1bec95c5e", number: 65, was: "Румынская тяга на одной ноге", axis: "Отягощение", options: ["штанга","гантели","гиря","резинка"] },
    { key: "rebuild_legs_67", id: "ce83799c-2572-4c3f-856c-32dc19e94fdc", number: 66, was: "Румынская тяга на одной ноге в тренажёре Смита", label: "тренажёр Смита" },
    { key: "rebuild_legs_68", id: "ac4dfa97-9d20-4a53-a7f8-f22dfd321f0d", number: 67, was: "Румынская тяга на одной ноге в рычажном тренажёре", label: "рычажный тренажёр" },
  ] },
  { name: "Ягодичный мост с опорой", members: [
    { key: "rebuild_legs_70", id: "5543338f-2820-42e9-b7bd-90db65e404de", number: 69, was: "Ягодичный мост с опорой", axis: "Отягощение", options: ["штанга","гиря","гантель","без отягощения"] },
    { key: "rebuild_legs_71", id: "e35c917e-add3-4d88-a08a-cb79eb9cd08e", number: 70, was: "Ягодичный мост в тренажёре Смита с опорой", label: "тренажёр Смита" },
  ] },
  { name: "Наклоны вперёд (Good Morning)", members: [
    { key: "rebuild_legs_83", id: "75469688-e059-4256-bb66-6cffd0e23d2d", number: 82, was: "Наклоны вперёд (Good Morning)", axis: "Отягощение", options: ["штанга","без отягощения"] },
    { key: "rebuild_legs_84", id: "123cff1c-a2dd-4854-afcb-10ca83de9487", number: 83, was: "Наклоны вперёд (Good Morning) в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Наклоны вперёд (Good Morning) на одной ноге", members: [
    { key: "rebuild_legs_86", id: "e9b71482-1be5-48df-9eed-5b63f6b371c6", number: 85, was: "Наклоны вперёд (Good Morning) на одной ноге", axis: "Отягощение", options: ["штанга","без отягощения"] },
    { key: "rebuild_legs_87", id: "1c7a774d-d896-434c-b093-7863021d5461", number: 86, was: "Наклоны вперёд (Good Morning) на одной ноге в тренажёре Смита", label: "тренажёр Смита" },
  ] },
  { name: "Жим лёжа на горизонтальной скамье", members: [
    { key: "rebuild_chest_1", id: "57225368-be75-4da3-9655-8082f21b893b", number: 115, was: "Жим штанги лёжа на горизонтальной скамье", label: "штанга" },
    { key: "rebuild_chest_2", id: "851d44d2-41be-4397-beef-21a44eb1c636", number: 116, was: "Жим гантелей лёжа на горизонтальной скамье", label: "гантели" },
    { key: "rebuild_chest_3", id: "fbf87c77-5580-4862-b57f-ed5444fd8ca2", number: 117, was: "Жим лёжа в тренажёре Смита на горизонтальной скамье", label: "тренажёр Смита" },
    { key: "rebuild_chest_4", id: "554ebfb5-5ac0-4bb7-a7b5-d6d4b6e560c9", number: 118, was: "Жим лёжа в рычажном тренажёре на горизонтальной скамье", label: "рычажный тренажёр" },
    { key: "rebuild_chest_5", id: "91ca729f-3ed3-4924-99f0-398670b56e29", number: 119, was: "Жим лёжа в кроссовере на горизонтальной скамье", label: "кроссовер" },
  ] },
  { name: "Жим лёжа (вариант Ларсена)", members: [
    { key: "rebuild_chest_6", id: "2cd16904-7c03-4db8-ad55-9abc05cd8665", number: 120, was: "Жим штанги лёжа (вариант Ларсена)", label: "штанга" },
    { key: "rebuild_chest_7", id: "73587d7e-997d-4ad0-a628-dfab8e92f277", number: 121, was: "Жим гантелей лёжа (вариант Ларсена)", label: "гантели" },
    { key: "rebuild_chest_8", id: "8f42a3cf-2ee7-4472-8d13-8f44a761e879", number: 122, was: "Жим лёжа в тренажёре Смита (вариант Ларсена)", label: "тренажёр Смита" },
    { key: "rebuild_chest_9", id: "299ab5e7-2db6-4e7c-9d3c-646fef4661f1", number: 123, was: "Жим лёжа в рычажном тренажёре (вариант Ларсена)", label: "рычажный тренажёр" },
    { key: "rebuild_chest_10", id: "83fef712-63e8-44b8-9e1f-19e5e03e96d2", number: 124, was: "Жим лёжа в кроссовере (вариант Ларсена)", label: "кроссовер" },
  ] },
  { name: "Жим лёжа на наклонной скамье", members: [
    { key: "rebuild_chest_11", id: "da17faa9-222c-43a4-91f7-5048ba0db4c4", number: 125, was: "Жим штанги лёжа на наклонной скамье", label: "штанга" },
    { key: "rebuild_chest_12", id: "f638390f-f231-4522-980e-382d6b071890", number: 126, was: "Жим гантелей лёжа на наклонной скамье", label: "гантели" },
    { key: "rebuild_chest_13", id: "71f012e1-dd97-41a8-a2f2-8d0541324db7", number: 127, was: "Жим лёжа в тренажёре Смита на наклонной скамье", label: "тренажёр Смита" },
    { key: "rebuild_chest_14", id: "7c0a5c97-a760-4251-b443-fdabc0012cff", number: 128, was: "Жим лёжа в рычажном тренажёре на наклонной скамье", label: "рычажный тренажёр" },
    { key: "rebuild_chest_15", id: "14ff3b2b-194b-4953-a1ff-a281bb4b50e1", number: 129, was: "Жим лёжа в кроссовере на наклонной скамье", label: "кроссовер" },
  ] },
  { name: "Жим лёжа на скамье с отрицательным наклоном", members: [
    { key: "rebuild_chest_16", id: "bb4e2b97-ad3c-4849-b41d-8aa0f88f52c9", number: 130, was: "Жим штанги лёжа на скамье с отрицательным наклоном", label: "штанга" },
    { key: "rebuild_chest_17", id: "ad5fac7c-1291-4582-9e78-b6c44c5d0dbd", number: 131, was: "Жим гантелей лёжа на скамье с отрицательным наклоном", label: "гантели" },
    { key: "rebuild_chest_18", id: "1a3106d5-487c-4cd5-8c6c-925c0210b1e6", number: 132, was: "Жим лёжа в тренажёре Смита на скамье с отрицательным наклоном", label: "тренажёр Смита" },
    { key: "rebuild_chest_19", id: "8b596ba6-3ef1-445e-bbb3-30d08cfc9ea8", number: 133, was: "Жим лёжа в рычажном тренажёре на скамье с отрицательным наклоном", label: "рычажный тренажёр" },
    { key: "rebuild_chest_20", id: "83623a91-010c-40d0-a673-1984d9a38910", number: 134, was: "Жим лёжа в кроссовере на скамье с отрицательным наклоном", label: "кроссовер" },
  ] },
  { name: "Жим сидя вперёд", members: [
    { key: "rebuild_chest_24", id: "162c401e-efb1-42af-a272-73cbe8a46687", number: 135, was: "Жим сидя в рычажном тренажёре вперёд", label: "рычажный тренажёр" },
    { key: "rebuild_chest_26", id: "3ea3c8d2-51d8-46df-98fe-77fe104ed915", number: 136, was: "Жим сидя в кроссовере вперёд", label: "кроссовер" },
    { key: "rebuild_chest_70", id: "1ada8d18-35d2-42f9-a9e1-4bddaf015b1b", number: 173, was: "Жим сидя в блочном тренажёре вперёд", label: "блочный тренажёр" },
  ] },
  { name: "Жим сидя вперёд в одну руку", members: [
    { key: "rebuild_chest_24_one_arm", id: "9aa5f4e2-0263-40df-9888-de51a57ff2c5", number: 341, was: "Жим сидя в рычажном тренажёре вперёд в одну руку", label: "рычажный тренажёр" },
    { key: "rebuild_chest_26_one_arm", id: "a5f98d8c-607d-4895-abf9-fd17909fffe5", number: 342, was: "Жим сидя в кроссовере вперёд в одну руку", label: "кроссовер" },
    { key: "rebuild_chest_70_one_arm", id: "3de59612-c96f-4e4e-aea0-8a1d88ce1c51", number: 345, was: "Жим сидя в блочном тренажёре вперёд в одну руку", label: "блочный тренажёр" },
  ] },
  { name: "Сведения рук лёжа на горизонтальной скамье", members: [
    { key: "rebuild_chest_30", id: "e0aa9efc-f13f-4a7d-b1a2-502706098224", number: 139, was: "Разведения гантелей лёжа на горизонтальной скамье", label: "гантели" },
    { key: "rebuild_chest_31", id: "54a9e693-da93-430e-bd42-9baecb05fbaf", number: 140, was: "Сведения рук лёжа в кроссовере на горизонтальной скамье", label: "кроссовер" },
  ] },
  { name: "Сведения рук лёжа на наклонной скамье", members: [
    { key: "rebuild_chest_32", id: "02baa79f-41e9-493e-a157-d4b961e7adde", number: 141, was: "Разведения гантелей лёжа на наклонной скамье", label: "гантели" },
    { key: "rebuild_chest_33", id: "4734a46b-1ad2-4cb5-94ab-44f4f378cfea", number: 142, was: "Сведения рук лёжа в кроссовере на наклонной скамье", label: "кроссовер" },
  ] },
  { name: "Сведения рук лёжа на скамье с отрицательным наклоном", members: [
    { key: "rebuild_chest_34", id: "eb60c290-9d3a-4388-8cad-e5664b9cf779", number: 143, was: "Разведения гантелей лёжа на скамье с отрицательным наклоном", label: "гантели" },
    { key: "rebuild_chest_35", id: "863bc0ad-df67-4919-8a43-ac6230e01104", number: 144, was: "Сведения рук лёжа в кроссовере на скамье с отрицательным наклоном", label: "кроссовер" },
  ] },
  { name: "Сгибания рук стоя", members: [
    { key: "rebuild_arms_2", id: "78d4eace-03b8-4f80-9810-cc174844338b", number: 174, was: "Сгибания рук со штангой стоя", label: "штанга" },
    { key: "rebuild_arms_3", id: "a0cd3fdb-5b3f-438e-8a93-4402eaf5a857", number: 175, was: "Сгибания рук с гантелями стоя", label: "гантели" },
    { key: "rebuild_arms_4", id: "44d3e81a-2313-43c5-b82f-81d9abe9c8ea", number: 176, was: "Сгибания рук с гирями стоя", label: "гири" },
    { key: "rebuild_arms_8", id: "bc202f6a-5b3b-4159-97e8-f72b49b3a01a", number: 180, was: "Сгибания рук стоя в кроссовере", label: "кроссовер" },
  ] },
  { name: "Сгибания рук стоя с опорой спины о стену", members: [
    { key: "rebuild_arms_5", id: "8241db5a-74cc-495c-a3fb-d97fa3b4dfc0", number: 177, was: "Сгибания рук со штангой стоя с опорой спины о стену", label: "штанга" },
    { key: "rebuild_arms_6", id: "09e1d069-e948-4fbd-bc99-895646a0e379", number: 178, was: "Сгибания рук с гантелями стоя с опорой спины о стену", label: "гантели" },
    { key: "rebuild_arms_7", id: "63294f61-f8f2-4a2f-a4e9-93f3099ab9e0", number: 179, was: "Сгибания рук с гирями стоя с опорой спины о стену", label: "гири" },
  ] },
  { name: "Сгибание руки стоя", members: [
    { key: "rebuild_arms_9", id: "0a1fc86d-7bd8-4f64-aebc-d738f3e55691", number: 181, was: "Сгибание руки с гантелью стоя", label: "гантель" },
    { key: "rebuild_arms_10", id: "0fef97e9-1f0e-4ab2-9d67-bc75b3a8c9fc", number: 182, was: "Сгибание руки стоя в кроссовере", label: "кроссовер" },
  ] },
  { name: "Сгибания рук с опорой грудью на скамью (45–60°)", members: [
    { key: "rebuild_arms_13", id: "34fead1d-e73b-4df7-88a0-ccf3dee59cb5", number: 185, was: "Сгибания рук со штангой с опорой грудью на скамью (45–60°)", label: "штанга" },
    { key: "rebuild_arms_14", id: "f14c11cc-1565-40f0-b925-092711454c24", number: 186, was: "Сгибания рук с гантелями с опорой грудью на скамью (45–60°)", label: "гантели" },
  ] },
  { name: "Сгибания рук на скамье Скотта", members: [
    { key: "rebuild_arms_15", id: "8e39b986-b6de-4980-9ff4-ed9dcf7bc6d0", number: 187, was: "Сгибания рук со штангой на скамье Скотта", label: "штанга" },
    { key: "rebuild_arms_16", id: "24a065ac-0ca4-4702-b770-572489f718c8", number: 188, was: "Сгибания рук с гантелями на скамье Скотта", label: "гантели" },
  ] },
  { name: "Сгибания рук в тренажёре Скотта", members: [
    { key: "rebuild_arms_17", id: "86e95d40-ab45-44fc-8b2d-99918ba074e1", number: 189, was: "Сгибания рук в блочном тренажёре Скотта", label: "блочный тренажёр" },
    { key: "rebuild_arms_18", id: "8b04ee4d-b57d-4604-8de6-4790e66bab8c", number: 190, was: "Сгибания рук в рычажном тренажёре Скотта", label: "рычажный тренажёр" },
  ] },
  { name: "Сгибания рук в тренажёре Скотта в одну руку", members: [
    { key: "rebuild_arms_17_one_arm", id: "00c586a8-0618-434e-b1ac-0dc1f9c12315", number: 361, was: "Сгибания рук в блочном тренажёре Скотта в одну руку", label: "блочный тренажёр" },
    { key: "rebuild_arms_18_one_arm", id: "330202df-f672-4079-815a-e59df0b046e4", number: 362, was: "Сгибания рук в рычажном тренажёре Скотта в одну руку", label: "рычажный тренажёр" },
  ] },
  { name: "Разгибания рук из-за головы стоя", members: [
    { key: "rebuild_arms_22", id: "802eedb7-c800-424c-8bc4-71c4506dba92", number: 194, was: "Разгибания рук со штангой из-за головы стоя", label: "штанга" },
    { key: "rebuild_arms_23", id: "5c3e6181-0be2-40dd-8174-46358d017c09", number: 195, was: "Разгибания рук с гантелями из-за головы стоя", label: "гантели" },
  ] },
  { name: "Французский жим лёжа", members: [
    { key: "rebuild_arms_34", id: "0ecd7e38-29e4-4726-8926-bf64dfa2cbf7", number: 206, was: "Французский жим со штангой лёжа", label: "штанга" },
    { key: "rebuild_arms_35", id: "00354edc-093a-446d-aecb-5e7a6c50c5ce", number: 207, was: "Французский жим с гантелями лёжа", label: "гантели" },
  ] },
  { name: "Сгибания запястий стоя", members: [
    { key: "rebuild_arms_38", id: "92ab9e8b-7ac6-4d99-81da-a4d1f78f1a43", number: 209, was: "Сгибания запястий со штангой стоя", label: "штанга" },
    { key: "rebuild_arms_39", id: "20c4fced-0d76-4692-a5e5-d8f72b83d872", number: 210, was: "Сгибания запястий с гантелями стоя", label: "гантели" },
    { key: "rebuild_arms_40", id: "753fb4fa-d3cf-4f6d-991c-a12532da8c40", number: 211, was: "Сгибания запястий стоя в кроссовере", label: "кроссовер" },
  ] },
  { name: "Сгибания запястий сидя", members: [
    { key: "rebuild_arms_41", id: "74698ea4-8b13-4777-b975-2548b4c40fde", number: 212, was: "Сгибания запястий со штангой сидя", label: "штанга" },
    { key: "rebuild_arms_42", id: "fe11de28-89b2-46fb-b61d-b727ea6439a4", number: 213, was: "Сгибания запястий с гантелями сидя", label: "гантели" },
    { key: "rebuild_arms_43", id: "8ba93d69-45dd-4a48-9156-2b1bbbaf6bfb", number: 214, was: "Сгибания запястий сидя в кроссовере", label: "кроссовер" },
  ] },
  { name: "Разгибания запястий стоя", members: [
    { key: "rebuild_arms_44", id: "fff53277-ace6-416a-9ba0-b05b012a669d", number: 215, was: "Разгибания запястий со штангой стоя", label: "штанга" },
    { key: "rebuild_arms_45", id: "878a1a1b-17c2-43e6-8b0c-9e7633eca883", number: 216, was: "Разгибания запястий с гантелями стоя", label: "гантели" },
    { key: "rebuild_arms_46", id: "5ca3d188-f9e8-4321-9767-5297dbf2c06b", number: 217, was: "Разгибания запястий стоя в кроссовере", label: "кроссовер" },
  ] },
  { name: "Разгибания запястий сидя", members: [
    { key: "rebuild_arms_47", id: "3a7d1118-dec1-442f-aa1d-5e8beec2728e", number: 218, was: "Разгибания запястий со штангой сидя", label: "штанга" },
    { key: "rebuild_arms_48", id: "4eb81f1e-b5c7-49eb-af6c-18c7aa740385", number: 219, was: "Разгибания запястий с гантелями сидя", label: "гантели" },
    { key: "rebuild_arms_49", id: "46987305-95f4-4da0-85a1-494b0cde502a", number: 220, was: "Разгибания запястий сидя в кроссовере", label: "кроссовер" },
  ] },
  { name: "Пронация и супинация предплечья", members: [
    { key: "rebuild_arms_51", id: "d416252c-b6f1-486d-815f-9e40569eb123", number: 222, was: "Пронация и супинация предплечья с гирей", label: "гиря" },
    { key: "rebuild_arms_52", id: "fe8c1c86-18ad-455b-906d-3ae35dfa1171", number: 223, was: "Пронация и супинация предплечья с гантелью", label: "гантель" },
  ] },
  { name: "Пронация и супинация предплечья одной рукой", members: [
    { key: "rebuild_arms_51_one_arm", id: "f3503894-9d65-4234-95ff-19b9ef3fe8d1", number: 371, was: "Пронация и супинация предплечья с гирей одной рукой", label: "гиря" },
    { key: "rebuild_arms_52_one_arm", id: "401960a2-fac0-4cfc-919c-6fbc71c291e8", number: 372, was: "Пронация и супинация предплечья с гантелью одной рукой", label: "гантель" },
  ] },
  { name: "Жим стоя", members: [
    { key: "rebuild_shoulders_1", id: "35c3df36-3142-4493-8061-7f9eec0ea565", number: 226, was: "Жим штанги стоя", label: "штанга" },
    { key: "rebuild_shoulders_2", id: "c64c46b9-4e34-401d-9fb4-6604225fe3db", number: 227, was: "Жим гантелей стоя", label: "гантели" },
    { key: "rebuild_shoulders_5", id: "090543ec-015d-413d-b666-5883c08729ac", number: 230, was: "Жим гирь стоя", label: "гири" },
    { key: "rebuild_shoulders_7", id: "0a65f1cc-30e0-4ebc-a796-c2c823b4cce6", number: 232, was: "Жим в тренажёре Смита стоя", label: "тренажёр Смита" },
    { key: "rebuild_shoulders_8", id: "5afe534b-7b01-40ab-a0d3-3b0989d3dcd8", number: 233, was: "Жим в кроссовере стоя", label: "кроссовер" },
  ] },
  { name: "Жим стоя в одну руку", members: [
    { key: "rebuild_shoulders_9", id: "8460d664-9626-4493-a801-9b8996c48cc3", number: 234, was: "Жим гантелей стоя в одну руку", label: "гантель" },
    { key: "rebuild_shoulders_12", id: "9b0a5665-b219-447b-af75-fd01bbd19bb5", number: 237, was: "Жим гирь стоя в одну руку", label: "гиря" },
    { key: "rebuild_shoulders_13", id: "2eb95821-34de-4eff-af59-c5a788cc195d", number: 238, was: "Жим лэндмайна стоя в одну руку", label: "лэндмайн" },
  ] },
  { name: "Жим сидя", members: [
    { key: "rebuild_shoulders_14", id: "b4cd7130-ca8a-4580-9f3c-a8be31f55194", number: 239, was: "Жим гантелей сидя", label: "гантели" },
    { key: "rebuild_shoulders_17", id: "a050505c-baa0-49b3-8ffa-a78ee04abbe2", number: 242, was: "Жим штанги сидя", label: "штанга" },
    { key: "rebuild_shoulders_18", id: "805ca5b0-7f91-4bcb-9e0b-95747f3eb7ed", number: 243, was: "Жим гирь сидя", label: "гири" },
    { key: "rebuild_shoulders_19", id: "7f3ac019-9222-495b-a7e5-9622bf46e021", number: 244, was: "Жим в тренажёре Смита сидя", label: "тренажёр Смита" },
    { key: "rebuild_shoulders_20", id: "2f5b291e-9625-43b4-9f78-27d2d3af52ef", number: 245, was: "Жим сидя в блочном тренажёре", label: "блочный тренажёр" },
    { key: "rebuild_shoulders_21", id: "c4caf571-bdb1-4196-954a-16f013d69ec1", number: 246, was: "Жим сидя в рычажном тренажёре", label: "рычажный тренажёр" },
    { key: "rebuild_shoulders_22", id: "91bc46b6-edbf-4ad7-9993-b9c83c74c720", number: 247, was: "Жим в кроссовере сидя", label: "кроссовер" },
  ] },
  { name: "Жим сидя в одну руку", members: [
    { key: "rebuild_shoulders_23", id: "d404cb29-893c-4f26-80f5-584dcc9609bb", number: 248, was: "Жим гантелей сидя в одну руку", label: "гантель" },
    { key: "rebuild_shoulders_26", id: "952f50c7-6a70-443b-9e2d-2eebbb1fbe4a", number: 251, was: "Жим гирь сидя в одну руку", label: "гиря" },
    { key: "rebuild_shoulders_27", id: "cf92b1f9-8fab-485e-ab26-f2a97a9b9701", number: 252, was: "Жим сидя в блочном тренажёре в одну руку", label: "блочный тренажёр" },
    { key: "rebuild_shoulders_28", id: "9d93ed48-5afb-4e92-852a-ad6b17d61e21", number: 253, was: "Жим сидя в рычажном тренажёре в одну руку", label: "рычажный тренажёр" },
    { key: "rebuild_shoulders_22_one_arm", id: "0b1b3482-cdc0-4251-81e3-107926d93f7c", number: 357, was: "Жим в кроссовере сидя в одну руку", label: "кроссовер" },
  ] },
  { name: "Тяга к подбородку стоя", members: [
    { key: "rebuild_shoulders_29", id: "12150e9d-f7bd-47ef-b78e-b2e6e01b58f9", number: 254, was: "Тяга штанги к подбородку стоя", label: "штанга" },
    { key: "rebuild_shoulders_30", id: "c57e1d78-210e-44ed-b0d7-e33999dd9973", number: 255, was: "Тяга гантелей к подбородку стоя", label: "гантели" },
    { key: "rebuild_shoulders_31", id: "f951004c-1c50-43e2-b1e9-7a17402eb324", number: 256, was: "Тяга гирь к подбородку стоя", label: "гири" },
    { key: "rebuild_shoulders_37", id: "16316784-51d0-4fbb-98f9-28f612fbf13a", number: 262, was: "Тяга грифа Смита к подбородку стоя", label: "тренажёр Смита" },
  ] },
  { name: "Отведение рук в стороны в одну руку", members: [
    { key: "rebuild_shoulders_43", id: "890cc71e-9030-480a-bf50-39be3fc8c4c4", number: 268, was: "Отведение рук в стороны с лэндмайном в одну руку", label: "лэндмайн" },
    { key: "rebuild_shoulders_44", id: "232ff15f-ebae-4b08-9451-8e25e7aa4894", number: 269, was: "Отведение рук в стороны в кроссовере в одну руку", label: "кроссовер" },
  ] },
  { name: "Подъём перед собой", members: [
    { key: "rebuild_shoulders_52", id: "7805d35a-ab67-4f9e-bc7c-4dd24e08732b", number: 277, was: "Подъём гантелей перед собой", label: "гантели" },
    { key: "rebuild_shoulders_53", id: "5cf131bf-cd34-4cd9-bf1e-a146fdf02f92", number: 278, was: "Подъём штанги перед собой", label: "штанга" },
    { key: "rebuild_shoulders_54", id: "9bb8fafc-07ae-4039-bcd6-beb490e9e29a", number: 279, was: "Подъём диска перед собой", label: "диск" },
  ] },
  { name: "Тяга в наклоне", members: [
    { key: "rebuild_back_32", id: "c80a678a-2684-4b83-a301-4d609e7f76c0", number: 314, was: "Тяга штанги в наклоне", label: "штанга" },
    { key: "rebuild_back_36", id: "a0bb26e8-2312-4ef2-b6dd-c50a4dd88efc", number: 318, was: "Тяга гантелей в наклоне", label: "гантели" },
    { key: "rebuild_back_39", id: "69061318-d60e-4738-bee6-292497e52df4", number: 321, was: "Тяга в кроссовере в наклоне", label: "кроссовер" },
    { key: "rebuild_back_41", id: "b5db6dcc-bbe9-4025-8a2c-5231c2008270", number: 323, was: "Тяга грифа Смита в наклоне", label: "тренажёр Смита" },
  ] },
  { name: "Тяга с опорой грудью", members: [
    { key: "rebuild_back_33", id: "021a5270-e660-4acb-9332-a55ff28f97d7", number: 315, was: "Тяга штанги с опорой грудью", label: "штанга" },
    { key: "rebuild_back_37", id: "ddd54328-62bc-4458-9e53-5fb07cbd3e80", number: 319, was: "Тяга гантелей с опорой грудью", label: "гантели" },
  ] },
  { name: "Тяга в наклоне в одну руку", members: [
    { key: "rebuild_back_42", id: "69712bc4-761b-4d89-a832-480d58699d61", number: 324, was: "Тяга гантелей в наклоне в одну руку", label: "гантель" },
    { key: "rebuild_back_43", id: "efef775a-fc2b-4e74-9c97-3267aa1d6c55", number: 325, was: "Тяга гирь в наклоне в одну руку", label: "гиря" },
    { key: "rebuild_back_44", id: "a7cfbba0-1341-4585-97d8-bd87750d07ff", number: 326, was: "Тяга в кроссовере в наклоне в одну руку", label: "кроссовер" },
  ] },
  { name: "Пуловер", members: [
    { key: "rebuild_back_45", id: "6205b700-277e-4967-8b09-94fa0ca5c385", number: 327, was: "Пуловер с гантелью", label: "гантель" },
    { key: "rebuild_back_46", id: "f36fb675-04cd-415f-864d-e7f2e1896e11", number: 328, was: "Пуловер в кроссовере", label: "кроссовер" },
    { key: "rebuild_back_47", id: "43649514-7c88-4f7d-af58-a108d9d84630", number: 329, was: "Пуловер в рычажном тренажёре", label: "рычажный тренажёр" },
  ] },
  { name: "Шраги", members: [
    { key: "rebuild_back_49", id: "8eaf3216-d41a-4225-b046-69df89531c19", number: 331, was: "Шраги со штангой", label: "штанга" },
    { key: "rebuild_back_50", id: "bed53502-2ad6-4188-8cf0-b664bab5586d", number: 332, was: "Шраги с гантелями", label: "гантели" },
    { key: "rebuild_back_51", id: "faf2b219-cb48-4b21-9742-313856141fad", number: 333, was: "Шраги с трап-грифом", label: "трап-гриф" },
    { key: "rebuild_back_53", id: "84c25980-e883-49ac-9006-2d670b584bc2", number: 335, was: "Шраги в тренажёре Смита", label: "тренажёр Смита" },
    { key: "rebuild_back_54", id: "6a9af485-9b71-47c9-8b96-5f80ef6e015b", number: 336, was: "Шраги в кроссовере", label: "кроссовер" },
    { key: "rebuild_back_55", id: "e3080782-bfe3-42c4-b42d-b0275d1d5031", number: 337, was: "Шраги в рычажном тренажёре", label: "рычажный тренажёр" },
  ] },
]);

const byKey = new Map();
const byId = new Map();
for (const family of IMPLEMENT_FAMILIES) {
  for (const member of family.members) {
    const found = Object.freeze({ family, member });
    byKey.set(member.key, found);
    byId.set(member.id, found);
  }
}

/** The family of a card and its place in it, or null. A card is known by its key, else by its id. */
export function implementFamilyOf(exercise) {
  if (!exercise || exercise.owner_id) return null;
  const key = exercise.canonical_key ?? exercise.canonicalKey;
  if (key && byKey.has(key)) return byKey.get(key);
  for (const id of [exercise.linkedExerciseId, exercise.exerciseId, exercise.exercise_id, exercise.id]) {
    if (id && byId.has(String(id))) return byId.get(String(id));
  }
  return null;
}

const ownField = (member) => (member.axis ? variationField(member.axis) : null);

// #366. An open workout or an unsaved draft can still have the earlier axes of card 52.
// Prefer the catalog rule as soon as the card is refreshed. Never modify a cached option.
const MIXED_GRIP = Object.freeze({ 'Отягощение': Object.freeze(['штанга', 'трап-гриф']) });
export function mixedGripRequirements(exercise) {
  if (implementFamilyOf(exercise)?.member.number !== 52) return null;
  const axes = exercise.variation_axes ?? exercise.variationAxes;
  const grip = Array.isArray(axes) && axes.find(axis => axis?.label === 'Хват');
  const mixed = Array.isArray(grip?.options) && grip.options.find(option => option?.label === 'Разнохват');
  return mixed?.requires ?? MIXED_GRIP;
}

/** Every choice of a family in its order: `{ label, key, id, number, field }`; `field` is the card's own axis. */
export function implementChoices(family) {
  return family.members.flatMap((member) => (member.options ?? [member.label])
    .map((label) => ({ label, key: member.key, id: member.id, number: member.number, field: ownField(member) })));
}

/** What the card is done with, by the card and its settings; null while its own axis is not chosen. */
export function implementOf(exercise, settings) {
  const found = implementFamilyOf(exercise);
  if (!found) return null;
  if (found.member.label) return found.member.label;
  const value = settings?.[ownField(found.member)];
  return found.member.options.includes(value) ? value : null;
}

const capital = (text) => text.charAt(0).toLocaleUpperCase('ru') + text.slice(1);

/**
 * The statistics and the records count a movement as one exercise, whatever it was done with (the
 * owner's decision, 25 December 2026). The cards of the movement of a card, by id, its own first;
 * a card outside the list stands alone.
 */
export function movementExerciseIds(exerciseId) {
  if (!exerciseId) return [];
  const own = String(exerciseId);
  const found = byId.get(own);
  return found ? [own, ...found.family.members.map((member) => member.id).filter((id) => id !== own)] : [own];
}

/** One key for every card of a movement: the id of its first card; the card's own id outside the list. */
export function movementKeyOf(exerciseId) {
  if (!exerciseId) return exerciseId;
  return byId.get(String(exerciseId))?.family.members[0].id ?? exerciseId;
}

/**
 * The settings of a card with «Снаряд» in front. `fields`: what `settingFieldsFor` gave. The card's own
 * axis of the implement is not asked a second time.
 */
export function withImplementSetting(exercise, fields) {
  const found = implementFamilyOf(exercise);
  if (!found) return fields;
  const own = ownField(found.member);
  const definitions = (fields.definitions ?? []).filter((definition) => definition.field !== own);
  const implement = { field: IMPLEMENT_FIELD, label: IMPLEMENT_TITLE, options: implementChoices(found.family).map((choice) => choice.label), required: true };
  if (found.member.axis) implement.sourceLabel = found.member.axis;
  return { ...fields, exercise: [IMPLEMENT_FIELD, ...definitions.map((definition) => definition.field)], definitions: [implement, ...definitions] };
}

/** The settings as the sheet and the card's line show them: the implement under its own field. */
export function shownImplementSettings(exercise, settings) {
  const found = implementFamilyOf(exercise);
  if (!found) return settings;
  const { [ownField(found.member) ?? IMPLEMENT_FIELD]: _own, ...rest } = settings ?? {};
  return { [IMPLEMENT_FIELD]: implementOf(exercise, settings), ...rest };
}

/**
 * What was chosen in the sheet. Resolves to `{ settings, choice }`: the settings to keep on the card,
 * and the choice when it belongs to another card of the family (null: the card stays).
 */
export function chosenImplement(exercise, shown) {
  const found = implementFamilyOf(exercise);
  if (!found) return { settings: shown, choice: null };
  const { [IMPLEMENT_FIELD]: label, ...settings } = shown ?? {};
  const choice = implementChoices(found.family).find((item) => item.label === label) ?? null;
  const own = ownField(found.member);
  if (choice && choice.key !== found.member.key) return { settings, choice };
  if (own) {
    settings[own] = choice ? choice.label : null;
    // Validate the final draft too, in case the implement changed while the sheet was open.
    const allowed = mixedGripRequirements(exercise)?.[found.member.axis];
    if (choice && Array.isArray(allowed) && !allowed.includes(choice.label)
        && String(settings.grip_type_setting ?? '').trim().toLocaleLowerCase('ru') === 'разнохват') {
      settings.grip_type_setting = null;
    }
  }
  return { settings, choice: null };
}

/** The settings a card starts with after the implement was changed to `choice`. */
export function implementStartSettings(choice) {
  return choice?.field ? { [choice.field]: choice.label } : {};
}

/**
 * An exercise of a program moved to the card of another implement (`card`: its row of the base). Who
 * it is changes; its place in the workout, its sets and its plan stay. The settings start again.
 */
export function programExerciseWithImplement(item, card, choice) {
  return {
    ...item,
    id: card.id,
    linkedExerciseId: card.id,
    name: card.name,
    muscle_group: card.muscle_group ?? item.muscle_group,
    movement_type: card.movement_type ?? item.movement_type,
    canonical_key: card.canonical_key ?? null,
    variation_axes: card.variation_axes,
    equipment: card.equipment ?? null,
    difficulty: card.difficulty ?? item.difficulty ?? null,
    configuration: implementStartSettings(choice),
  };
}

/** The words a search finds the card by besides its name: what it was called and what it is done with. */
export function implementSearchText(exercise) {
  const found = implementFamilyOf(exercise);
  return found ? [found.member.was, ...(found.member.options ?? [found.member.label])].join(' ') : '';
}

/**
 * A list where the cards of one movement are one row. The row is the card already chosen
 * (`selectedIds`: each chosen one keeps its row), else the one `prefer` picks, else the first of the
 * family that the list holds. `implementLabels`: what the cards behind the row are done with.
 */
export function collapseImplementFamilies(exercises, { selectedIds = [], prefer = null } = {}) {
  const groups = new Map();
  for (const exercise of exercises ?? []) {
    const found = implementFamilyOf(exercise);
    if (!found) continue;
    if (!groups.has(found.family)) groups.set(found.family, []);
    groups.get(found.family).push({ exercise, order: found.family.members.indexOf(found.member), member: found.member });
  }
  const shown = new Map();
  for (const [family, present] of groups) {
    present.sort((a, b) => a.order - b.order);
    const chosen = present.filter((item) => selectedIds.includes(item.exercise.id));
    const rows = chosen.length ? chosen : [present.find((item) => prefer?.(item.exercise)) ?? present[0]];
    const labels = present.flatMap((item) => item.member.options ?? [item.member.label]).map(capital);
    shown.set(family, new Map(rows.map((item) => [item.exercise, { ...item.exercise, implementLabels: chosen.length > 1 ? (item.member.options ?? [item.member.label]).map(capital) : labels }])));
  }
  const result = [];
  const placed = new Set();
  for (const exercise of exercises ?? []) {
    const found = implementFamilyOf(exercise);
    if (!found) { result.push(exercise); continue; }
    if (placed.has(found.family)) continue;
    placed.add(found.family);
    result.push(...shown.get(found.family).values());
  }
  return result;
}
