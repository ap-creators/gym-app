-- Issue #233: «Тренажёр» vanished from the exercise card. The base rebuilt from the sheets was never
-- linked to the kinds of machines (exercise_machine_profiles): only the retired exercises of the
-- previous catalogue were, so no current exercise could have a machine.
-- The same list, with the machine's characteristics, is in src/lib/rebuiltExerciseMachines.js.
-- Only adds links: no exercise, machine or recorded set is changed. Repeatable.
begin;
insert into public.exercise_machine_profiles(exercise_id,machine_profile_id)
select e.id, m.id
from (values
  (array['guided_plates'], array[
    'rebuild_legs_7','rebuild_legs_22','rebuild_legs_24','rebuild_legs_28','rebuild_legs_32','rebuild_legs_36',
    'rebuild_legs_38','rebuild_legs_40','rebuild_legs_54','rebuild_legs_58','rebuild_legs_64','rebuild_legs_67',
    'rebuild_legs_71','rebuild_legs_75','rebuild_legs_84','rebuild_legs_87','rebuild_legs_93','rebuild_legs_94',
    'rebuild_legs_100','rebuild_legs_101','rebuild_legs_113','rebuild_legs_114','rebuild_legs_8','rebuild_legs_9',
    'rebuild_legs_10','rebuild_legs_11','rebuild_legs_25','rebuild_legs_26','rebuild_legs_29','rebuild_legs_30',
    'rebuild_legs_81','rebuild_legs_85','rebuild_legs_88','rebuild_legs_41','rebuild_legs_42','rebuild_back_41',
    'rebuild_back_53','rebuild_chest_3','rebuild_chest_8','rebuild_chest_13','rebuild_chest_18','rebuild_chest_23',
    'rebuild_shoulders_7','rebuild_shoulders_19','rebuild_shoulders_37']),
  (array['selectorized','plate_lever','stack_lever'], array[
    'rebuild_legs_43','rebuild_legs_44','rebuild_legs_72','rebuild_legs_76','rebuild_legs_46','rebuild_legs_48',
    'rebuild_legs_47','rebuild_legs_49','rebuild_legs_51','rebuild_legs_78','rebuild_legs_79','rebuild_legs_80',
    'rebuild_legs_91','rebuild_legs_92','rebuild_legs_89','rebuild_legs_90','rebuild_chest_37','rebuild_chest_38',
    'rebuild_shoulders_47','rebuild_shoulders_50','rebuild_arms_19','rebuild_arms_20','rebuild_arms_31','rebuild_arms_32',
    'rebuild_arms_33','rebuild_arms_53']),
  (array['guided_plates','selectorized','plate_lever','stack_lever'], array[
    'rebuild_legs_82']),
  (array['plate_lever','stack_lever'], array[
    'rebuild_legs_115','rebuild_legs_55','rebuild_legs_65','rebuild_legs_68','rebuild_legs_108','rebuild_back_24',
    'rebuild_back_25','rebuild_back_30','rebuild_back_31','rebuild_back_40','rebuild_back_47','rebuild_back_55',
    'rebuild_chest_4','rebuild_chest_9','rebuild_chest_14','rebuild_chest_19','rebuild_chest_24','rebuild_chest_25',
    'rebuild_shoulders_21','rebuild_shoulders_28','rebuild_arms_18']),
  (array['cable_stack'], array[
    'rebuild_legs_95','rebuild_legs_96','rebuild_legs_97','rebuild_back_21','rebuild_back_22','rebuild_back_29',
    'rebuild_back_26','rebuild_back_27','rebuild_back_28','rebuild_back_23','rebuild_back_39','rebuild_back_44',
    'rebuild_back_48','rebuild_back_54','rebuild_back_46','rebuild_chest_5','rebuild_chest_10','rebuild_chest_15',
    'rebuild_chest_20','rebuild_chest_26','rebuild_chest_27','rebuild_chest_28','rebuild_chest_29','rebuild_chest_31',
    'rebuild_chest_33','rebuild_chest_35','rebuild_chest_39','rebuild_chest_40','rebuild_chest_41','rebuild_chest_36',
    'rebuild_shoulders_8','rebuild_shoulders_22','rebuild_shoulders_35','rebuild_shoulders_41','rebuild_shoulders_44','rebuild_shoulders_57',
    'rebuild_shoulders_36','rebuild_shoulders_55','rebuild_shoulders_48','rebuild_shoulders_51','rebuild_arms_10','rebuild_arms_26',
    'rebuild_arms_40','rebuild_arms_43','rebuild_arms_46','rebuild_arms_49','rebuild_arms_8','rebuild_arms_25']),
  (array['bodyweight_support'], array[
    'rebuild_legs_15','rebuild_legs_103','rebuild_legs_104','rebuild_legs_105','rebuild_legs_106','rebuild_back_56',
    'rebuild_back_57']),
  (array['assisted'], array[
    'rebuild_back_17','rebuild_back_18','rebuild_back_19','rebuild_back_20','rebuild_chest_65']),
  (array['landmine'], array[
    'rebuild_back_38']),
  (array['selectorized'], array[
    'rebuild_chest_70','rebuild_shoulders_20','rebuild_shoulders_27','rebuild_shoulders_40','rebuild_arms_17'])
) as link(profiles,exercises)
join public.exercises e on e.canonical_key=any(link.exercises) and e.owner_id is null
join public.machine_profiles m on m.code=any(link.profiles)
on conflict do nothing;
commit;
