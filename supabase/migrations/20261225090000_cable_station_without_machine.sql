-- Issue #285: an exercise at a crossover or a free cable has no machine to choose or to enter. Its
-- station is the same for everyone and has no seat or foot support, so the card showed «Тренажёр не
-- выбран» for nothing. The links of these exercises to the kinds of machines are removed; the client
-- holds the same list (cableStationExercises in src/lib/rebuiltExerciseMachines.js) and shows no
-- «Тренажёр» line for them with or without the links.
-- Pulldowns and seated rows keep their machine: it has a seat and a support that are set.
-- Only links are removed. A machine a person created in such an exercise stays as a row and is listed
-- nowhere; the sets recorded on it keep pointing at it. Repeatable.
begin;
delete from public.exercise_machine_profiles p
using public.exercises e
where e.id=p.exercise_id and e.owner_id is null and e.canonical_key = any(array[
  'rebuild_legs_95','rebuild_legs_96','rebuild_legs_97','rebuild_back_23','rebuild_back_39','rebuild_back_44',
  'rebuild_back_46','rebuild_back_48','rebuild_back_54','rebuild_chest_5','rebuild_chest_10','rebuild_chest_15',
  'rebuild_chest_20','rebuild_chest_26','rebuild_chest_27','rebuild_chest_28','rebuild_chest_29','rebuild_chest_31',
  'rebuild_chest_33','rebuild_chest_35','rebuild_chest_36','rebuild_chest_39','rebuild_chest_40','rebuild_chest_41',
  'rebuild_shoulders_8','rebuild_shoulders_22','rebuild_shoulders_35','rebuild_shoulders_36','rebuild_shoulders_41','rebuild_shoulders_44',
  'rebuild_shoulders_48','rebuild_shoulders_51','rebuild_shoulders_55','rebuild_shoulders_57','rebuild_arms_8','rebuild_arms_10',
  'rebuild_arms_25','rebuild_arms_26','rebuild_arms_40','rebuild_arms_43','rebuild_arms_46','rebuild_arms_49',
  'standing_cable_fly','low_cable_curl','rope_pushdown','straight_bar_pushdown','single_arm_pushdown','kneeling_cable_crunch'
]);
commit;
