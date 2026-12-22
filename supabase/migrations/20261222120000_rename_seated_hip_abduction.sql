-- The seated machine exercise for the outer thigh is an abduction, «Отведение ног сидя в тренажёре» (#236).
--
-- Before: the rebuilt legs base called it «Разведение ног сидя в тренажёре», while its type of movement
-- was already «Отведение» and every other exercise of the kind in the base is named «Отведение …».
--
-- Now the card of the base carries the right name. Programs, planned workouts and workouts keep a copy
-- of the name beside the link to the exercise, and a program shows that copy first, so the copies of
-- this very exercise that still hold the old catalogue name are corrected too. A copy a person worded
-- differently, and every other exercise, are left as they are.
--
-- The exercise keeps its id and canonical key (`rebuild_legs_90`): results, machines, execution settings
-- and the link to the retired cards are untouched. Safe to run again: the second run changes nothing.

begin;

update public.exercises
set name = 'Отведение ног сидя в тренажёре'
where canonical_key = 'rebuild_legs_90'
  and owner_id is null
  and name = 'Разведение ног сидя в тренажёре';

-- Its equipment tag, shown on the card and offered in the «Оборудование» filter, named the machine the
-- same wrong way. No other exercise carries this tag.
update public.exercises
set equipment_tag = 'Тренажёр отведения ног'
where canonical_key = 'rebuild_legs_90'
  and owner_id is null
  and equipment_tag = 'Тренажёр разведения ног';

update public.program_workout_exercises as item
set exercise_name_snapshot = 'Отведение ног сидя в тренажёре'
from public.exercises as exercise
where exercise.canonical_key = 'rebuild_legs_90'
  and exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = 'Разведение ног сидя в тренажёре';

update public.scheduled_workout_exercises as item
set exercise_name_snapshot = 'Отведение ног сидя в тренажёре'
from public.exercises as exercise
where exercise.canonical_key = 'rebuild_legs_90'
  and exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = 'Разведение ног сидя в тренажёре';

update public.workout_session_exercises as item
set exercise_name_snapshot = 'Отведение ног сидя в тренажёре'
from public.exercises as exercise
where exercise.canonical_key = 'rebuild_legs_90'
  and exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = 'Разведение ног сидя в тренажёре';

commit;
