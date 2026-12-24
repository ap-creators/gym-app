-- «Hammer» is a make of machines, not a kind of exercise: the names of the exercises call the machine by
-- what it is, «рычажный тренажёр» (the owner's decision of 24 December 2026, with the batch of exercise
-- parameters, #239).
--
-- Before: thirteen cards of the rebuilt base had «Hammer» in the name («Тяга в Hammer сверху», «Жим сидя
-- в Hammer»), while four others of the same machine were already «… в рычажном тренажёре».
--
-- Now the thirteen carry the agreed names. Only the name changes: the equipment tag «Рычажный тренажёр
-- (Hammer)», the technique texts and the machines people created and named themselves stay as they are
-- (the owner's word). Programs, planned workouts and workouts keep a copy of the name beside the link
-- to the exercise, and a program shows that copy first, so the copies of these very exercises that
-- still hold the old catalogue name are corrected too. A copy a person worded differently, and every
-- other exercise, are left as they are.
--
-- Each exercise keeps its id and canonical key: results, machines, execution settings, clips and the
-- link to the retired cards are untouched. The exercises of one arm and one leg made of these cards
-- (20261225110000) are created with the new names at once. Safe to run again: the second run changes
-- nothing.

begin;

create temporary table hammer_names (canonical_key text primary key, old_name text not null, new_name text not null) on commit drop;
insert into hammer_names (canonical_key, old_name, new_name) values
  ('rebuild_chest_4', 'Жим лёжа в рычажном тренажёре Hammer на горизонтальной скамье', 'Жим лёжа в рычажном тренажёре на горизонтальной скамье'),
  ('rebuild_chest_9', 'Жим лёжа в рычажном тренажёре Hammer (вариант Ларсена)', 'Жим лёжа в рычажном тренажёре (вариант Ларсена)'),
  ('rebuild_chest_14', 'Жим лёжа в рычажном тренажёре Hammer на наклонной скамье', 'Жим лёжа в рычажном тренажёре на наклонной скамье'),
  ('rebuild_chest_19', 'Жим лёжа в рычажном тренажёре Hammer на скамье с отрицательным наклоном', 'Жим лёжа в рычажном тренажёре на скамье с отрицательным наклоном'),
  ('rebuild_chest_24', 'Жим сидя в тренажёре Hammer вперёд', 'Жим сидя в рычажном тренажёре вперёд'),
  ('rebuild_shoulders_21', 'Жим сидя в Hammer', 'Жим сидя в рычажном тренажёре'),
  ('rebuild_shoulders_28', 'Жим сидя в Hammer в одну руку', 'Жим сидя в рычажном тренажёре в одну руку'),
  ('rebuild_back_24', 'Тяга в Hammer сверху', 'Тяга сверху в рычажном тренажёре'),
  ('rebuild_back_25', 'Тяга в Hammer по диагонали спереди', 'Тяга по диагонали спереди в рычажном тренажёре'),
  ('rebuild_back_30', 'Горизонтальная тяга в Hammer к груди', 'Горизонтальная тяга к груди в рычажном тренажёре'),
  ('rebuild_back_31', 'Горизонтальная тяга в Hammer к поясу', 'Горизонтальная тяга к поясу в рычажном тренажёре'),
  ('rebuild_back_47', 'Пуловер в Hammer', 'Пуловер в рычажном тренажёре'),
  ('rebuild_legs_115', 'Разгибания ног Hammer', 'Разгибания ног в рычажном тренажёре');

update public.program_workout_exercises as item
set exercise_name_snapshot = renamed.new_name
from public.exercises as exercise
join hammer_names as renamed on renamed.canonical_key = exercise.canonical_key
where exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = renamed.old_name;

update public.scheduled_workout_exercises as item
set exercise_name_snapshot = renamed.new_name
from public.exercises as exercise
join hammer_names as renamed on renamed.canonical_key = exercise.canonical_key
where exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = renamed.old_name;

update public.workout_session_exercises as item
set exercise_name_snapshot = renamed.new_name
from public.exercises as exercise
join hammer_names as renamed on renamed.canonical_key = exercise.canonical_key
where exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = renamed.old_name;

update public.exercises as exercise
set name = renamed.new_name
from hammer_names as renamed
where exercise.canonical_key = renamed.canonical_key
  and exercise.owner_id is null
  and exercise.name = renamed.old_name;

commit;
