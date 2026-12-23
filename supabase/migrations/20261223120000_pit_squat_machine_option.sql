-- «Приседания из ямы» is the common name; it is done with a belt or in a machine (#280, #282).
--
-- Before: the rebuilt legs base had the card «Приседания с поясным отягощением» with one choice, «Постановка ног».
-- A person looking for «Приседания из ямы» did not find it and made an exercise of their own, which has
-- no technique animation; the lever machine for these squats was not in the base at all.
--
-- Now the card of the base is named «Приседания из ямы» and has a second choice, «Оборудование»: «пояс»
-- (what the card was until now: two elevations, the weight on the belt) and «тренажёр» (the lever belt
-- squat machine). The new choice is added after «Постановка ног» and its first option is «пояс», so a
-- program or a workout that already uses the card goes on meaning exactly what it meant.
--
-- Programs, planned workouts and workouts keep a copy of the name beside the link to the exercise; the
-- copies of this very exercise that still hold the old catalogue name are corrected too. A copy a person
-- worded differently, a person's own exercise and every other exercise are left as they are.
--
-- The old name stays a hidden search name of the card, so «пояс» and «с поясным отягощением» go on
-- finding it in the search of the exercise lists.
--
-- The exercise keeps its id, catalogue number and canonical key (`rebuild_legs_12`): results, execution
-- settings and the link to the retired card are untouched. Safe to run again: the second run changes nothing.

begin;

update public.exercises
set name = 'Приседания из ямы'
where canonical_key = 'rebuild_legs_12'
  and owner_id is null
  and name = 'Приседания с поясным отягощением';

-- The column of the choices is on the real server, but no file of the repository creates it: a copy of
-- the server built from the files (the tester's) gets it here. On the real server this changes nothing.
alter table public.exercises
  add column if not exists variation_axes jsonb not null default '[]'::jsonb check (jsonb_typeof(variation_axes) = 'array');

update public.exercises
set variation_axes = variation_axes || $pit_squat$[{"label":"Оборудование","options":[{"label":"пояс","description":"Классический вариант: вы стоите на двух возвышениях, а отягощение висит на поясе между ними.\n\nИзменение техники: Встаньте на две устойчивые опоры одинаковой высоты и опустите отягощение на цепи пояса между ними; руки держите на поясе или перед собой для равновесия.","equipment_tag":"Пояс с отягощением","variation_description":"Классический вариант: вы стоите на двух возвышениях, а отягощение висит на поясе между ними.","technique_change":"Встаньте на две устойчивые опоры одинаковой высоты и опустите отягощение на цепи пояса между ними; руки держите на поясе или перед собой для равновесия.","technique_full":"1. Встаньте на две устойчивые опоры одинаковой высоты и надёжно закрепите отягощение на поясе так, чтобы оно свободно проходило между опорами и ногами.\n2. Начните присед одновременным сгибанием тазобедренных и коленных суставов; колени направляйте по линии носков.\n3. Опускайтесь до контролируемой глубины без потери опоры стоп и нейтрального положения спины; отягощение не должно касаться пола.\n4. Разогните ноги и вернитесь вверх, не сводя колени и не поднимая пятки."},{"label":"тренажёр","description":"В тренажёре нагрузку даёт рычаг с дисками: пояс пристёгнут к рычагу, а руки держатся за рукояти, поэтому сохранять равновесие проще.\n\nИзменение техники: Встаньте на платформу тренажёра по обе стороны от прорези, пристегните пояс к рычагу и возьмитесь за рукояти; выпрямитесь, уберите упор рычага и приседайте, держась за рукояти только для равновесия.","equipment_tag":"Тренажёр","variation_description":"В тренажёре нагрузку даёт рычаг с дисками: пояс пристёгнут к рычагу, а руки держатся за рукояти, поэтому сохранять равновесие проще.","technique_change":"Встаньте на платформу тренажёра по обе стороны от прорези, пристегните пояс к рычагу и возьмитесь за рукояти; выпрямитесь, уберите упор рычага и приседайте, держась за рукояти только для равновесия.","technique_full":"1. Встаньте на платформу тренажёра по обе стороны от прорези, наденьте пояс на таз, пристегните его к рычагу и возьмитесь за рукояти перед собой.\n2. Выпрямитесь, чтобы рычаг поднялся, и уберите его упор.\n3. Начните присед одновременным сгибанием тазобедренных и коленных суставов; колени направляйте по линии носков, за рукояти держитесь только для равновесия.\n4. Опускайтесь до контролируемой глубины без потери опоры стоп и нейтрального положения спины.\n5. Разогните ноги и вернитесь вверх, не сводя колени и не поднимая пятки; после последнего повторения верните упор и только затем отстегните пояс."}]}]$pit_squat$::jsonb
where canonical_key = 'rebuild_legs_12'
  and owner_id is null
  and jsonb_typeof(variation_axes) = 'array'
  and not exists (
    select 1 from jsonb_array_elements(variation_axes) as axis where axis->>'label' = 'Оборудование'
  );

update public.program_workout_exercises as item
set exercise_name_snapshot = 'Приседания из ямы'
from public.exercises as exercise
where exercise.canonical_key = 'rebuild_legs_12'
  and exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = 'Приседания с поясным отягощением';

update public.scheduled_workout_exercises as item
set exercise_name_snapshot = 'Приседания из ямы'
from public.exercises as exercise
where exercise.canonical_key = 'rebuild_legs_12'
  and exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = 'Приседания с поясным отягощением';

update public.workout_session_exercises as item
set exercise_name_snapshot = 'Приседания из ямы'
from public.exercises as exercise
where exercise.canonical_key = 'rebuild_legs_12'
  and exercise.owner_id is null
  and item.exercise_id = exercise.id
  and item.exercise_name_snapshot = 'Приседания с поясным отягощением';

insert into public.exercise_aliases (exercise_id, alias, language, alias_type)
select exercise.id, 'Приседания с поясным отягощением', 'ru', 'legacy'
from public.exercises as exercise
where exercise.canonical_key = 'rebuild_legs_12'
  and exercise.owner_id is null
  and not exists (
    select 1 from public.exercise_aliases as alias
    where alias.exercise_id = exercise.id
      and alias.language = 'ru'
      and lower(btrim(alias.alias)) = lower('Приседания с поясным отягощением')
  );

commit;
