-- Issue #206: a set is two numbers, `weight` and `reps`, for every exercise. What they mean is told by
-- the exercise (src/lib/setResult.js): seconds of a hold and steps of a carry are in `reps`, the help of
-- an assisted machine is in `weight`.
-- Until now the old cards with a measurement contract kept their numbers in `result_v2` and left the two
-- columns empty. This file fills the columns from it. `result_v2` itself is not touched: it stays as the
-- archive of what was typed. Safe to apply before the new client is published:
-- * a client that still writes `result_v2` is accepted as before, and its numbers reach the columns too;
-- * a client that writes the columns of a set with an archive is accepted, and the archive stays.
-- A number the columns cannot hold (a carry by distance or time, cardio, a hold over 999 seconds or with
-- a fraction of a second) is not forced into them: both columns stay empty and the archive keeps it.
-- Repeatable: the second run changes nothing.
begin;
do $$
declare
  def text := pg_get_functiondef('public.validate_result_snapshot_v2()'::regprocedure);
  step text[];
  card record;
  recorded jsonb;
  settings jsonb;
  candidate jsonb;
  kept jsonb;
  key text;
  -- The order of a «settings-v2» key (configurationFields in src/lib/exerciseConfiguration.js). The first
  -- five are the machine's own characteristics: they are kept with the machine, not on the exercise.
  fields constant text[] := array['seat_setting','back_setting','foot_support_setting','handle_setting','handle_position_setting',
    'grip_width_setting','grip_type_setting','stance_width_setting','toes_direction_setting','toes_pitch_setting',
    'platform_height_setting','heels_setting','bench_angle_setting'];
begin
  if position('one_set_format' in def) > 0 then return; end if; -- already applied

  -- 1. The check of `result_v2`: the columns may be filled, and it fills them itself.
  foreach step slice 1 in array array[
    [E'\n    or new.weight is not null or new.reps is not null then', ' then'],
    [E'Carry requires steps, distance or time'' using errcode=''23514'';\n  end if;\n  return new;',
     E'Carry requires steps, distance or time'' using errcode=''23514'';\n  end if;\n'
     '  -- one_set_format: the two columns are the result, this snapshot is the archive of it.\n'
     '  new.weight:=(r->>case when kind=''assisted_reps'' then ''assistance_weight'' else ''weight'' end)::numeric;\n'
     '  n:=(r->>case when kind=''duration'' then ''duration_seconds'' else ''reps'' end)::numeric;\n'
     '  if n<1 or n>999 or trunc(n)<>n or kind=''cardio''\n'
     '    or (kind=''carry'' and n is null and (r->>''duration_seconds'' is not null or r->>''distance_meters'' is not null)) then\n'
     '    new.weight:=null; n:=null;\n'
     '  end if;\n'
     '  new.reps:=n;\n'
     '  return new;']
  ] loop
    if (length(def) - length(replace(def, step[1], ''))) / length(step[1]) <> 1 then
      raise exception 'validate_result_snapshot_v2 differs from the expected one near: %', left(btrim(step[1], E' \n'), 60);
    end if;
    def := replace(def, step[1], step[2]);
  end loop;
  execute def;
  -- It runs only for a write that names `result_v2`: a write of the columns alone has nothing to do with the
  -- archive and must not be measured by it.
  drop trigger validate_result_snapshot_v2 on public.performed_sets;
  create trigger validate_result_snapshot_v2 before insert or update of result_v2, workout_session_exercise_id
    on public.performed_sets for each row execute function public.validate_result_snapshot_v2();

  -- 2. The recorded sets, by the same rule. Filling the columns is not an activity of the user, so it does not
  -- postpone the end of a workout that was left open.
  alter table public.performed_sets disable trigger gym_workout_activity_sets;
  update public.performed_sets s set weight = v.weight, reps = v.reps
  from (
    select id, (result_v2->>case when result_v2->>'measurement_type' = 'assisted_reps' then 'assistance_weight' else 'weight' end)::numeric as weight,
      (result_v2->>case when result_v2->>'measurement_type' = 'duration' then 'duration_seconds' else 'reps' end)::numeric as reps
    from public.performed_sets where result_v2 is not null
  ) v
  where v.id = s.id and s.weight is null and s.reps is null
    and (v.reps is null or (v.reps between 1 and 999 and trunc(v.reps) = v.reps))
    and s.result_v2->>'measurement_type' <> 'cardio'
    and not (s.result_v2->>'measurement_type' = 'carry' and v.reps is null
      and (s.result_v2->>'duration_seconds' is not null or s.result_v2->>'distance_meters' is not null));
  alter table public.performed_sets enable trigger gym_workout_activity_sets;

  -- 3. The machine and «как выполняю» of those sets go where every other exercise keeps them, on the
  -- exercise of the workout (#173, #233). A machine or a setting is often chosen after the first set, so they
  -- are taken from the last set that names one, a completed set before an unmarked one. What a card already
  -- says stays; settings that are only the copy of the program's plan give way to what was really done.
  for card in
    select e.id, coalesce(e.configuration, '{}'::jsonb) as configuration,
      coalesce(p.configuration, '{}'::jsonb) - 'equipment_instance_id' as plan,
      exists (select 1 from public.exercise_machine_profiles m where m.exercise_id = e.exercise_id) as on_machine,
      (select s.result_v2->'equipment_instance_id' from public.performed_sets s
        where s.workout_session_exercise_id = e.id and s.result_v2->>'equipment_instance_id' is not null
        order by s.completed desc, s.set_number desc limit 1) as machine,
      (select array_agg(s.result_v2->>'configuration_key' order by s.completed desc, s.set_number desc) from public.performed_sets s
        where s.workout_session_exercise_id = e.id and s.result_v2->>'configuration_key' like 'settings-v2:%') as keys
    from public.workout_session_exercises e
    left join public.scheduled_workout_exercises p on p.id = e.source_scheduled_workout_exercise_id
    where exists (select 1 from public.performed_sets s where s.workout_session_exercise_id = e.id and s.result_v2 is not null)
    order by e.id
  loop
    settings := null;
    foreach key in array coalesce(card.keys, array[]::text[]) loop
      begin
        recorded := substr(key, length('settings-v2:') + 1)::jsonb;
        select jsonb_object_agg(fields[i], recorded->(i - 1)) into candidate from generate_series(6, 13) i;
        if jsonb_typeof(recorded->13) = 'object' then candidate := candidate || (recorded->13); end if;
      exception when others then candidate := null; -- a key the app cannot read either
      end;
      if jsonb_strip_nulls(coalesce(candidate, '{}'::jsonb)) <> '{}'::jsonb then settings := candidate; exit; end if;
    end loop;
    kept := card.configuration - 'equipment_instance_id';
    if jsonb_strip_nulls(coalesce(settings, '{}'::jsonb)) = '{}'::jsonb or kept not in ('{}'::jsonb, card.plan)
      or jsonb_strip_nulls(settings) = jsonb_strip_nulls(kept) then
      settings := kept;
    end if;
    if card.configuration ? 'equipment_instance_id' then
      settings := settings || jsonb_build_object('equipment_instance_id', card.configuration->'equipment_instance_id');
    elsif card.on_machine then
      settings := settings || jsonb_build_object('equipment_instance_id', card.machine);
    end if;
    if settings <> card.configuration then
      update public.workout_session_exercises set configuration = settings where id = card.id;
    end if;
  end loop;
end $$;
revoke all on function public.validate_result_snapshot_v2() from public, anon, authenticated;
comment on column public.performed_sets.result_v2 is
  'Archive (#206): what was typed before every set became `weight` and `reps`. Written only by clients older than December 2026.';
commit;
