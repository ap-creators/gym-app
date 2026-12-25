-- Issue #178: what an exercise is done with is not a part of its name. The cards of one movement, one
-- for each implement («Румынская тяга со штангой», «… с гантелями», «… в тренажёре Смита»), now carry the
-- name of the movement alone («Румынская тяга»); the app shows them as one exercise and asks the
-- implement as «Снаряд» in «Настройки выполнения» (`src/lib/exerciseImplements.js`). The owner agreed
-- the list on 24 December 2026; the three movements of one arm are the pairs made the same day (#239).
--
-- Only the name changes. Every card keeps its id and canonical key, so its results, machines, clips,
-- technique and settings stay where they are, and a program keeps pointing at the very card it had:
-- the exercise opens with the implement it was planned with.
-- A program and a planned workout keep a copy of the name and show it first, so the copies that still
-- hold the catalogue name are corrected too. A copy a person worded differently is left alone, and so
-- are the workouts already done: they say what was written then.
--
-- A program of the catalogue names its exercises, and joining it finds each card by that name
-- (`resolve_catalog_exercise`), never guessing among several. So a card keeps the name it had as a
-- hidden name of the kind «legacy», and one card of every movement, the one that stood first, also
-- answers to the name of the movement; the function looks at these names when the name alone does
-- not tell. The search of the app reads the same hidden names.
-- Safe to run again: the second run changes nothing.

begin;

create temporary table implement_names (canonical_key text primary key, new_name text not null) on commit drop;
insert into implement_names (canonical_key, new_name) values
  ('rebuild_legs_2', 'Приседания'),
  ('rebuild_legs_3', 'Приседания'),
  ('rebuild_legs_4', 'Приседания'),
  ('rebuild_legs_5', 'Приседания'),
  ('rebuild_legs_6', 'Приседания'),
  ('rebuild_legs_7', 'Приседания'),
  ('rebuild_legs_22', 'Выпады назад'),
  ('rebuild_legs_24', 'Выпады вперёд'),
  ('rebuild_legs_28', 'Выпады на месте'),
  ('rebuild_legs_32', 'Болгарские выпады'),
  ('rebuild_legs_38', 'Боковые выпады'),
  ('rebuild_legs_40', 'Перекрёстные выпады'),
  ('rebuild_legs_54', 'Становая тяга классическая'),
  ('rebuild_legs_55', 'Становая тяга классическая'),
  ('rebuild_legs_56', 'Становая тяга сумо'),
  ('rebuild_legs_57', 'Становая тяга сумо'),
  ('rebuild_legs_58', 'Становая тяга сумо'),
  ('rebuild_legs_59', 'Румынская тяга'),
  ('rebuild_legs_60', 'Румынская тяга'),
  ('rebuild_legs_61', 'Румынская тяга'),
  ('rebuild_legs_62', 'Румынская тяга'),
  ('rebuild_legs_64', 'Румынская тяга'),
  ('rebuild_legs_65', 'Румынская тяга'),
  ('rebuild_legs_67', 'Румынская тяга на одной ноге'),
  ('rebuild_legs_68', 'Румынская тяга на одной ноге'),
  ('rebuild_legs_71', 'Ягодичный мост с опорой'),
  ('rebuild_legs_84', 'Наклоны вперёд (Good Morning)'),
  ('rebuild_legs_87', 'Наклоны вперёд (Good Morning) на одной ноге'),
  ('rebuild_chest_1', 'Жим лёжа на горизонтальной скамье'),
  ('rebuild_chest_2', 'Жим лёжа на горизонтальной скамье'),
  ('rebuild_chest_3', 'Жим лёжа на горизонтальной скамье'),
  ('rebuild_chest_4', 'Жим лёжа на горизонтальной скамье'),
  ('rebuild_chest_5', 'Жим лёжа на горизонтальной скамье'),
  ('rebuild_chest_6', 'Жим лёжа (вариант Ларсена)'),
  ('rebuild_chest_7', 'Жим лёжа (вариант Ларсена)'),
  ('rebuild_chest_8', 'Жим лёжа (вариант Ларсена)'),
  ('rebuild_chest_9', 'Жим лёжа (вариант Ларсена)'),
  ('rebuild_chest_10', 'Жим лёжа (вариант Ларсена)'),
  ('rebuild_chest_11', 'Жим лёжа на наклонной скамье'),
  ('rebuild_chest_12', 'Жим лёжа на наклонной скамье'),
  ('rebuild_chest_13', 'Жим лёжа на наклонной скамье'),
  ('rebuild_chest_14', 'Жим лёжа на наклонной скамье'),
  ('rebuild_chest_15', 'Жим лёжа на наклонной скамье'),
  ('rebuild_chest_16', 'Жим лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_17', 'Жим лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_18', 'Жим лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_19', 'Жим лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_20', 'Жим лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_24', 'Жим сидя вперёд'),
  ('rebuild_chest_26', 'Жим сидя вперёд'),
  ('rebuild_chest_70', 'Жим сидя вперёд'),
  ('rebuild_chest_24_one_arm', 'Жим сидя вперёд в одну руку'),
  ('rebuild_chest_26_one_arm', 'Жим сидя вперёд в одну руку'),
  ('rebuild_chest_70_one_arm', 'Жим сидя вперёд в одну руку'),
  ('rebuild_chest_30', 'Сведения рук лёжа на горизонтальной скамье'),
  ('rebuild_chest_31', 'Сведения рук лёжа на горизонтальной скамье'),
  ('rebuild_chest_32', 'Сведения рук лёжа на наклонной скамье'),
  ('rebuild_chest_33', 'Сведения рук лёжа на наклонной скамье'),
  ('rebuild_chest_34', 'Сведения рук лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_35', 'Сведения рук лёжа на скамье с отрицательным наклоном'),
  ('rebuild_arms_2', 'Сгибания рук стоя'),
  ('rebuild_arms_3', 'Сгибания рук стоя'),
  ('rebuild_arms_4', 'Сгибания рук стоя'),
  ('rebuild_arms_8', 'Сгибания рук стоя'),
  ('rebuild_arms_5', 'Сгибания рук стоя с опорой спины о стену'),
  ('rebuild_arms_6', 'Сгибания рук стоя с опорой спины о стену'),
  ('rebuild_arms_7', 'Сгибания рук стоя с опорой спины о стену'),
  ('rebuild_arms_9', 'Сгибание руки стоя'),
  ('rebuild_arms_10', 'Сгибание руки стоя'),
  ('rebuild_arms_13', 'Сгибания рук с опорой грудью на скамью (45–60°)'),
  ('rebuild_arms_14', 'Сгибания рук с опорой грудью на скамью (45–60°)'),
  ('rebuild_arms_15', 'Сгибания рук на скамье Скотта'),
  ('rebuild_arms_16', 'Сгибания рук на скамье Скотта'),
  ('rebuild_arms_17', 'Сгибания рук в тренажёре Скотта'),
  ('rebuild_arms_18', 'Сгибания рук в тренажёре Скотта'),
  ('rebuild_arms_17_one_arm', 'Сгибания рук в тренажёре Скотта в одну руку'),
  ('rebuild_arms_18_one_arm', 'Сгибания рук в тренажёре Скотта в одну руку'),
  ('rebuild_arms_22', 'Разгибания рук из-за головы стоя'),
  ('rebuild_arms_23', 'Разгибания рук из-за головы стоя'),
  ('rebuild_arms_34', 'Французский жим лёжа'),
  ('rebuild_arms_35', 'Французский жим лёжа'),
  ('rebuild_arms_38', 'Сгибания запястий стоя'),
  ('rebuild_arms_39', 'Сгибания запястий стоя'),
  ('rebuild_arms_40', 'Сгибания запястий стоя'),
  ('rebuild_arms_41', 'Сгибания запястий сидя'),
  ('rebuild_arms_42', 'Сгибания запястий сидя'),
  ('rebuild_arms_43', 'Сгибания запястий сидя'),
  ('rebuild_arms_44', 'Разгибания запястий стоя'),
  ('rebuild_arms_45', 'Разгибания запястий стоя'),
  ('rebuild_arms_46', 'Разгибания запястий стоя'),
  ('rebuild_arms_47', 'Разгибания запястий сидя'),
  ('rebuild_arms_48', 'Разгибания запястий сидя'),
  ('rebuild_arms_49', 'Разгибания запястий сидя'),
  ('rebuild_arms_51', 'Пронация и супинация предплечья'),
  ('rebuild_arms_52', 'Пронация и супинация предплечья'),
  ('rebuild_arms_51_one_arm', 'Пронация и супинация предплечья одной рукой'),
  ('rebuild_arms_52_one_arm', 'Пронация и супинация предплечья одной рукой'),
  ('rebuild_shoulders_1', 'Жим стоя'),
  ('rebuild_shoulders_2', 'Жим стоя'),
  ('rebuild_shoulders_5', 'Жим стоя'),
  ('rebuild_shoulders_7', 'Жим стоя'),
  ('rebuild_shoulders_8', 'Жим стоя'),
  ('rebuild_shoulders_9', 'Жим стоя в одну руку'),
  ('rebuild_shoulders_12', 'Жим стоя в одну руку'),
  ('rebuild_shoulders_13', 'Жим стоя в одну руку'),
  ('rebuild_shoulders_14', 'Жим сидя'),
  ('rebuild_shoulders_17', 'Жим сидя'),
  ('rebuild_shoulders_18', 'Жим сидя'),
  ('rebuild_shoulders_19', 'Жим сидя'),
  ('rebuild_shoulders_20', 'Жим сидя'),
  ('rebuild_shoulders_21', 'Жим сидя'),
  ('rebuild_shoulders_22', 'Жим сидя'),
  ('rebuild_shoulders_23', 'Жим сидя в одну руку'),
  ('rebuild_shoulders_26', 'Жим сидя в одну руку'),
  ('rebuild_shoulders_27', 'Жим сидя в одну руку'),
  ('rebuild_shoulders_28', 'Жим сидя в одну руку'),
  ('rebuild_shoulders_22_one_arm', 'Жим сидя в одну руку'),
  ('rebuild_shoulders_29', 'Тяга к подбородку стоя'),
  ('rebuild_shoulders_30', 'Тяга к подбородку стоя'),
  ('rebuild_shoulders_31', 'Тяга к подбородку стоя'),
  ('rebuild_shoulders_37', 'Тяга к подбородку стоя'),
  ('rebuild_shoulders_43', 'Отведение рук в стороны в одну руку'),
  ('rebuild_shoulders_44', 'Отведение рук в стороны в одну руку'),
  ('rebuild_shoulders_52', 'Подъём перед собой'),
  ('rebuild_shoulders_53', 'Подъём перед собой'),
  ('rebuild_shoulders_54', 'Подъём перед собой'),
  ('rebuild_back_32', 'Тяга в наклоне'),
  ('rebuild_back_36', 'Тяга в наклоне'),
  ('rebuild_back_39', 'Тяга в наклоне'),
  ('rebuild_back_41', 'Тяга в наклоне'),
  ('rebuild_back_33', 'Тяга с опорой грудью'),
  ('rebuild_back_37', 'Тяга с опорой грудью'),
  ('rebuild_back_42', 'Тяга в наклоне в одну руку'),
  ('rebuild_back_43', 'Тяга в наклоне в одну руку'),
  ('rebuild_back_44', 'Тяга в наклоне в одну руку'),
  ('rebuild_back_45', 'Пуловер'),
  ('rebuild_back_46', 'Пуловер'),
  ('rebuild_back_47', 'Пуловер'),
  ('rebuild_back_49', 'Шраги'),
  ('rebuild_back_50', 'Шраги'),
  ('rebuild_back_51', 'Шраги'),
  ('rebuild_back_53', 'Шраги'),
  ('rebuild_back_54', 'Шраги'),
  ('rebuild_back_55', 'Шраги');

create temporary table implement_former_names (canonical_key text not null, former_name text not null, primary key (canonical_key, former_name)) on commit drop;
insert into implement_former_names (canonical_key, former_name) values
  ('rebuild_legs_2', 'Приседания со штангой на плечах'),
  ('rebuild_legs_3', 'Приседания со штангой на груди'),
  ('rebuild_legs_4', 'Приседания со штангой за спиной'),
  ('rebuild_legs_5', 'Приседания с гирей'),
  ('rebuild_legs_6', 'Приседания без отягощения'),
  ('rebuild_legs_7', 'Приседания в тренажёре Смита'),
  ('rebuild_legs_22', 'Выпады назад в тренажёре Смита'),
  ('rebuild_legs_24', 'Выпады вперёд в тренажёре Смита'),
  ('rebuild_legs_28', 'Выпады на месте в тренажёре Смита'),
  ('rebuild_legs_32', 'Болгарские выпады в тренажёре Смита'),
  ('rebuild_legs_38', 'Боковые выпады в тренажёре Смита'),
  ('rebuild_legs_40', 'Перекрёстные выпады в тренажёре Смита'),
  ('rebuild_legs_54', 'Становая тяга классическая в тренажёре Смита'),
  ('rebuild_legs_55', 'Становая тяга классическая в рычажном тренажёре'),
  ('rebuild_legs_56', 'Становая тяга сумо со штангой'),
  ('rebuild_legs_57', 'Становая тяга сумо с гирей'),
  ('rebuild_legs_58', 'Становая тяга сумо в тренажёре Смита'),
  ('rebuild_legs_59', 'Румынская тяга со штангой'),
  ('rebuild_legs_60', 'Румынская тяга с гантелями'),
  ('rebuild_legs_61', 'Румынская тяга с гирей'),
  ('rebuild_legs_62', 'Румынская тяга с резинкой'),
  ('rebuild_legs_64', 'Румынская тяга в тренажёре Смита'),
  ('rebuild_legs_65', 'Румынская тяга в рычажном тренажёре'),
  ('rebuild_legs_67', 'Румынская тяга на одной ноге в тренажёре Смита'),
  ('rebuild_legs_68', 'Румынская тяга на одной ноге в рычажном тренажёре'),
  ('rebuild_legs_71', 'Ягодичный мост в тренажёре Смита с опорой'),
  ('rebuild_legs_84', 'Наклоны вперёд (Good Morning) в тренажёре Смита'),
  ('rebuild_legs_87', 'Наклоны вперёд (Good Morning) на одной ноге в тренажёре Смита'),
  ('rebuild_chest_1', 'Жим штанги лёжа на горизонтальной скамье'),
  ('rebuild_chest_2', 'Жим гантелей лёжа на горизонтальной скамье'),
  ('rebuild_chest_3', 'Жим лёжа в тренажёре Смита на горизонтальной скамье'),
  ('rebuild_chest_4', 'Жим лёжа в рычажном тренажёре на горизонтальной скамье'),
  ('rebuild_chest_5', 'Жим лёжа в кроссовере на горизонтальной скамье'),
  ('rebuild_chest_6', 'Жим штанги лёжа (вариант Ларсена)'),
  ('rebuild_chest_7', 'Жим гантелей лёжа (вариант Ларсена)'),
  ('rebuild_chest_8', 'Жим лёжа в тренажёре Смита (вариант Ларсена)'),
  ('rebuild_chest_9', 'Жим лёжа в рычажном тренажёре (вариант Ларсена)'),
  ('rebuild_chest_10', 'Жим лёжа в кроссовере (вариант Ларсена)'),
  ('rebuild_chest_11', 'Жим штанги лёжа на наклонной скамье'),
  ('rebuild_chest_12', 'Жим гантелей лёжа на наклонной скамье'),
  ('rebuild_chest_13', 'Жим лёжа в тренажёре Смита на наклонной скамье'),
  ('rebuild_chest_14', 'Жим лёжа в рычажном тренажёре на наклонной скамье'),
  ('rebuild_chest_15', 'Жим лёжа в кроссовере на наклонной скамье'),
  ('rebuild_chest_16', 'Жим штанги лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_17', 'Жим гантелей лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_18', 'Жим лёжа в тренажёре Смита на скамье с отрицательным наклоном'),
  ('rebuild_chest_19', 'Жим лёжа в рычажном тренажёре на скамье с отрицательным наклоном'),
  ('rebuild_chest_20', 'Жим лёжа в кроссовере на скамье с отрицательным наклоном'),
  ('rebuild_chest_24', 'Жим сидя в рычажном тренажёре вперёд'),
  ('rebuild_chest_26', 'Жим сидя в кроссовере вперёд'),
  ('rebuild_chest_70', 'Жим сидя в блочном тренажёре вперёд'),
  ('rebuild_chest_24_one_arm', 'Жим сидя в рычажном тренажёре вперёд в одну руку'),
  ('rebuild_chest_26_one_arm', 'Жим сидя в кроссовере вперёд в одну руку'),
  ('rebuild_chest_70_one_arm', 'Жим сидя в блочном тренажёре вперёд в одну руку'),
  ('rebuild_chest_30', 'Разведения гантелей лёжа на горизонтальной скамье'),
  ('rebuild_chest_31', 'Сведения рук лёжа в кроссовере на горизонтальной скамье'),
  ('rebuild_chest_32', 'Разведения гантелей лёжа на наклонной скамье'),
  ('rebuild_chest_33', 'Сведения рук лёжа в кроссовере на наклонной скамье'),
  ('rebuild_chest_34', 'Разведения гантелей лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_35', 'Сведения рук лёжа в кроссовере на скамье с отрицательным наклоном'),
  ('rebuild_arms_2', 'Сгибания рук со штангой стоя'),
  ('rebuild_arms_3', 'Сгибания рук с гантелями стоя'),
  ('rebuild_arms_4', 'Сгибания рук с гирями стоя'),
  ('rebuild_arms_8', 'Сгибания рук стоя в кроссовере'),
  ('rebuild_arms_5', 'Сгибания рук со штангой стоя с опорой спины о стену'),
  ('rebuild_arms_6', 'Сгибания рук с гантелями стоя с опорой спины о стену'),
  ('rebuild_arms_7', 'Сгибания рук с гирями стоя с опорой спины о стену'),
  ('rebuild_arms_9', 'Сгибание руки с гантелью стоя'),
  ('rebuild_arms_10', 'Сгибание руки стоя в кроссовере'),
  ('rebuild_arms_13', 'Сгибания рук со штангой с опорой грудью на скамью (45–60°)'),
  ('rebuild_arms_14', 'Сгибания рук с гантелями с опорой грудью на скамью (45–60°)'),
  ('rebuild_arms_15', 'Сгибания рук со штангой на скамье Скотта'),
  ('rebuild_arms_16', 'Сгибания рук с гантелями на скамье Скотта'),
  ('rebuild_arms_17', 'Сгибания рук в блочном тренажёре Скотта'),
  ('rebuild_arms_18', 'Сгибания рук в рычажном тренажёре Скотта'),
  ('rebuild_arms_17_one_arm', 'Сгибания рук в блочном тренажёре Скотта в одну руку'),
  ('rebuild_arms_18_one_arm', 'Сгибания рук в рычажном тренажёре Скотта в одну руку'),
  ('rebuild_arms_22', 'Разгибания рук со штангой из-за головы стоя'),
  ('rebuild_arms_23', 'Разгибания рук с гантелями из-за головы стоя'),
  ('rebuild_arms_34', 'Французский жим со штангой лёжа'),
  ('rebuild_arms_35', 'Французский жим с гантелями лёжа'),
  ('rebuild_arms_38', 'Сгибания запястий со штангой стоя'),
  ('rebuild_arms_39', 'Сгибания запястий с гантелями стоя'),
  ('rebuild_arms_40', 'Сгибания запястий стоя в кроссовере'),
  ('rebuild_arms_41', 'Сгибания запястий со штангой сидя'),
  ('rebuild_arms_42', 'Сгибания запястий с гантелями сидя'),
  ('rebuild_arms_43', 'Сгибания запястий сидя в кроссовере'),
  ('rebuild_arms_44', 'Разгибания запястий со штангой стоя'),
  ('rebuild_arms_45', 'Разгибания запястий с гантелями стоя'),
  ('rebuild_arms_46', 'Разгибания запястий стоя в кроссовере'),
  ('rebuild_arms_47', 'Разгибания запястий со штангой сидя'),
  ('rebuild_arms_48', 'Разгибания запястий с гантелями сидя'),
  ('rebuild_arms_49', 'Разгибания запястий сидя в кроссовере'),
  ('rebuild_arms_51', 'Пронация и супинация предплечья с гирей'),
  ('rebuild_arms_52', 'Пронация и супинация предплечья с гантелью'),
  ('rebuild_arms_51_one_arm', 'Пронация и супинация предплечья с гирей одной рукой'),
  ('rebuild_arms_52_one_arm', 'Пронация и супинация предплечья с гантелью одной рукой'),
  ('rebuild_shoulders_1', 'Жим штанги стоя'),
  ('rebuild_shoulders_2', 'Жим гантелей стоя'),
  ('rebuild_shoulders_5', 'Жим гирь стоя'),
  ('rebuild_shoulders_7', 'Жим в тренажёре Смита стоя'),
  ('rebuild_shoulders_8', 'Жим в кроссовере стоя'),
  ('rebuild_shoulders_9', 'Жим гантелей стоя в одну руку'),
  ('rebuild_shoulders_12', 'Жим гирь стоя в одну руку'),
  ('rebuild_shoulders_13', 'Жим лэндмайна стоя в одну руку'),
  ('rebuild_shoulders_14', 'Жим гантелей сидя'),
  ('rebuild_shoulders_17', 'Жим штанги сидя'),
  ('rebuild_shoulders_18', 'Жим гирь сидя'),
  ('rebuild_shoulders_19', 'Жим в тренажёре Смита сидя'),
  ('rebuild_shoulders_20', 'Жим сидя в блочном тренажёре'),
  ('rebuild_shoulders_21', 'Жим сидя в рычажном тренажёре'),
  ('rebuild_shoulders_22', 'Жим в кроссовере сидя'),
  ('rebuild_shoulders_23', 'Жим гантелей сидя в одну руку'),
  ('rebuild_shoulders_26', 'Жим гирь сидя в одну руку'),
  ('rebuild_shoulders_27', 'Жим сидя в блочном тренажёре в одну руку'),
  ('rebuild_shoulders_28', 'Жим сидя в рычажном тренажёре в одну руку'),
  ('rebuild_shoulders_22_one_arm', 'Жим в кроссовере сидя в одну руку'),
  ('rebuild_shoulders_29', 'Тяга штанги к подбородку стоя'),
  ('rebuild_shoulders_30', 'Тяга гантелей к подбородку стоя'),
  ('rebuild_shoulders_31', 'Тяга гирь к подбородку стоя'),
  ('rebuild_shoulders_37', 'Тяга грифа Смита к подбородку стоя'),
  ('rebuild_shoulders_43', 'Отведение рук в стороны с лэндмайном в одну руку'),
  ('rebuild_shoulders_44', 'Отведение рук в стороны в кроссовере в одну руку'),
  ('rebuild_shoulders_52', 'Подъём гантелей перед собой'),
  ('rebuild_shoulders_53', 'Подъём штанги перед собой'),
  ('rebuild_shoulders_54', 'Подъём диска перед собой'),
  ('rebuild_back_32', 'Тяга штанги в наклоне'),
  ('rebuild_back_36', 'Тяга гантелей в наклоне'),
  ('rebuild_back_39', 'Тяга в кроссовере в наклоне'),
  ('rebuild_back_41', 'Тяга грифа Смита в наклоне'),
  ('rebuild_back_33', 'Тяга штанги с опорой грудью'),
  ('rebuild_back_37', 'Тяга гантелей с опорой грудью'),
  ('rebuild_back_42', 'Тяга гантелей в наклоне в одну руку'),
  ('rebuild_back_43', 'Тяга гирь в наклоне в одну руку'),
  ('rebuild_back_44', 'Тяга в кроссовере в наклоне в одну руку'),
  ('rebuild_back_45', 'Пуловер с гантелью'),
  ('rebuild_back_46', 'Пуловер в кроссовере'),
  ('rebuild_back_47', 'Пуловер в рычажном тренажёре'),
  ('rebuild_back_49', 'Шраги со штангой'),
  ('rebuild_back_50', 'Шраги с гантелями'),
  ('rebuild_back_51', 'Шраги с трап-грифом'),
  ('rebuild_back_53', 'Шраги в тренажёре Смита'),
  ('rebuild_back_54', 'Шраги в кроссовере'),
  ('rebuild_back_55', 'Шраги в рычажном тренажёре'),
  ('rebuild_legs_2', 'Приседания'),
  ('rebuild_legs_21', 'Выпады назад'),
  ('rebuild_legs_23', 'Выпады вперёд'),
  ('rebuild_legs_27', 'Выпады на месте'),
  ('rebuild_legs_31', 'Болгарские выпады'),
  ('rebuild_legs_37', 'Боковые выпады'),
  ('rebuild_legs_39', 'Перекрёстные выпады'),
  ('rebuild_legs_53', 'Становая тяга классическая'),
  ('rebuild_legs_56', 'Становая тяга сумо'),
  ('rebuild_legs_59', 'Румынская тяга'),
  ('rebuild_legs_66', 'Румынская тяга на одной ноге'),
  ('rebuild_legs_70', 'Ягодичный мост с опорой'),
  ('rebuild_legs_83', 'Наклоны вперёд (Good Morning)'),
  ('rebuild_legs_86', 'Наклоны вперёд (Good Morning) на одной ноге'),
  ('rebuild_chest_1', 'Жим лёжа на горизонтальной скамье'),
  ('rebuild_chest_6', 'Жим лёжа (вариант Ларсена)'),
  ('rebuild_chest_11', 'Жим лёжа на наклонной скамье'),
  ('rebuild_chest_16', 'Жим лёжа на скамье с отрицательным наклоном'),
  ('rebuild_chest_24', 'Жим сидя вперёд'),
  ('rebuild_chest_24_one_arm', 'Жим сидя вперёд в одну руку'),
  ('rebuild_chest_30', 'Сведения рук лёжа на горизонтальной скамье'),
  ('rebuild_chest_32', 'Сведения рук лёжа на наклонной скамье'),
  ('rebuild_chest_34', 'Сведения рук лёжа на скамье с отрицательным наклоном'),
  ('rebuild_arms_2', 'Сгибания рук стоя'),
  ('rebuild_arms_5', 'Сгибания рук стоя с опорой спины о стену'),
  ('rebuild_arms_9', 'Сгибание руки стоя'),
  ('rebuild_arms_13', 'Сгибания рук с опорой грудью на скамью (45–60°)'),
  ('rebuild_arms_15', 'Сгибания рук на скамье Скотта'),
  ('rebuild_arms_17', 'Сгибания рук в тренажёре Скотта'),
  ('rebuild_arms_17_one_arm', 'Сгибания рук в тренажёре Скотта в одну руку'),
  ('rebuild_arms_22', 'Разгибания рук из-за головы стоя'),
  ('rebuild_arms_34', 'Французский жим лёжа'),
  ('rebuild_arms_38', 'Сгибания запястий стоя'),
  ('rebuild_arms_41', 'Сгибания запястий сидя'),
  ('rebuild_arms_44', 'Разгибания запястий стоя'),
  ('rebuild_arms_47', 'Разгибания запястий сидя'),
  ('rebuild_arms_51', 'Пронация и супинация предплечья'),
  ('rebuild_arms_51_one_arm', 'Пронация и супинация предплечья одной рукой'),
  ('rebuild_shoulders_1', 'Жим стоя'),
  ('rebuild_shoulders_9', 'Жим стоя в одну руку'),
  ('rebuild_shoulders_14', 'Жим сидя'),
  ('rebuild_shoulders_23', 'Жим сидя в одну руку'),
  ('rebuild_shoulders_29', 'Тяга к подбородку стоя'),
  ('rebuild_shoulders_43', 'Отведение рук в стороны в одну руку'),
  ('rebuild_shoulders_52', 'Подъём перед собой'),
  ('rebuild_back_32', 'Тяга в наклоне'),
  ('rebuild_back_33', 'Тяга с опорой грудью'),
  ('rebuild_back_42', 'Тяга в наклоне в одну руку'),
  ('rebuild_back_45', 'Пуловер'),
  ('rebuild_back_49', 'Шраги');

insert into public.exercise_aliases (exercise_id, alias, language, alias_type)
select exercise.id, former.former_name, 'ru', 'legacy'
from implement_former_names as former
join public.exercises as exercise on exercise.canonical_key = former.canonical_key and exercise.owner_id is null
where not exists (
  select 1 from public.exercise_aliases as known
  where known.exercise_id = exercise.id
    and known.alias_type = 'legacy'
    and public.catalog_normalize(known.alias) = public.catalog_normalize(former.former_name)
);

update public.program_workout_exercises as item
set exercise_name_snapshot = renamed.new_name
from public.exercises as exercise
join implement_names as renamed on renamed.canonical_key = exercise.canonical_key
where exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = exercise.name
  and exercise.name <> renamed.new_name;

update public.scheduled_workout_exercises as item
set exercise_name_snapshot = renamed.new_name
from public.exercises as exercise
join implement_names as renamed on renamed.canonical_key = exercise.canonical_key
where exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = exercise.name
  and exercise.name <> renamed.new_name;

update public.exercises as exercise
set name = renamed.new_name
from implement_names as renamed
where exercise.canonical_key = renamed.canonical_key
  and exercise.owner_id is null
  and exercise.name <> renamed.new_name;

-- The one card a name means. As before: the card that alone carries the name, a published one before
-- an old one. New: when the name alone does not tell (no card, or the several cards of one movement),
-- the old card that alone has it as a name it had. Still never a guess among several.
create or replace function public.resolve_catalog_exercise(p_name text)
returns uuid language sql stable security invoker set search_path='' as $$
  with candidates as (
    select e.id,e.status from public.exercises e
    where e.owner_id is null and e.status in ('published','legacy') and (
      public.catalog_normalize(e.name)=public.catalog_normalize(p_name)
      or (e.status='published' and exists(select 1 from public.exercise_aliases a
        where a.exercise_id=e.id and public.catalog_normalize(a.alias)=public.catalog_normalize(p_name)))
    )
  ), preferred as (
    select * from candidates where status='published'
    union all select * from candidates where status='legacy' and not exists(select 1 from candidates where status='published')
  ), former as (
    select e.id from public.exercises e
    where e.owner_id is null and e.status='legacy' and exists(select 1 from public.exercise_aliases a
      where a.exercise_id=e.id and a.alias_type='legacy' and public.catalog_normalize(a.alias)=public.catalog_normalize(p_name))
  ) select case
    when (select count(*) from preferred)=1 then (select id from preferred)
    when (select count(*) from former)=1 then (select id from former)
    else null end;
$$;
revoke all on function public.resolve_catalog_exercise(text) from public,anon;
grant execute on function public.resolve_catalog_exercise(text) to authenticated,service_role;

commit;
