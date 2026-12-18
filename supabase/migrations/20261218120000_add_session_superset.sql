-- Issue #248: a superset can be added to an active workout, as one exercise can (#61).
--   * The exercises come in the order they are done: two to twenty, each of them once. They go to the
--     end of the workout as one superset: one new group, `p_rest_seconds` after a round and
--     `p_rounds` empty working sets for every member (the rounds of a superset are its sets, #168).
--   * Scope 'program' also adds the superset to the program, exactly as add_session_exercise does
--     for one exercise: to the template workout and to every such workout that has not started yet.
--     A planned row takes the group and the rest from its template row (the trigger of #168).
--   * The same checks as add_session_exercise: the caller's own active, not paused workout; every
--     exercise the caller can read that is not retired; a program the caller owns for 'program'.
--   * Returns the ids of the new session exercises in the given order.

create or replace function public.add_session_superset(
  p_session_id uuid, p_exercise_ids uuid[], p_rounds integer default 3, p_rest_seconds integer default 90, p_scope text default 'session')
returns uuid[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_scheduled_workout_id uuid;
  v_template_workout_id uuid;
  v_count integer := coalesce(cardinality(p_exercise_ids), 0);
  v_group uuid := gen_random_uuid();
  v_exercise_id uuid;
  v_name text;
  v_template_exercise_id uuid;
  v_target record;
  v_planned_exercise_id uuid;
  v_source_exercise_id uuid;
  v_id uuid;
  v_ids uuid[] := '{}';
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('session', 'program') then
    raise exception 'Invalid add scope' using errcode = '22023';
  end if;
  if v_count < 2 or v_count > 20 then
    raise exception 'A superset needs two to twenty exercises' using errcode = '22023';
  end if;
  -- count(distinct) skips nulls, so an empty element is refused here too.
  if (select count(distinct e.id) from unnest(p_exercise_ids) as e(id)) <> v_count then
    raise exception 'The exercises of a superset must differ' using errcode = '22023';
  end if;
  if p_rounds is null or p_rounds < 1 or p_rounds > 20 then
    raise exception 'A superset has 1 to 20 rounds' using errcode = '22023';
  end if;
  if p_rest_seconds is null or p_rest_seconds < 0 or p_rest_seconds > 3600 then
    raise exception 'Superset rest must be between 0 and 3600 seconds' using errcode = '22023';
  end if;
  -- The lock lines up two quick taps, so they cannot take the same positions.
  select ws.scheduled_workout_id, sw.source_program_workout_id
    into v_scheduled_workout_id, v_template_workout_id
  from public.workout_sessions ws
  left join public.scheduled_workouts sw on sw.id = ws.scheduled_workout_id
  where ws.id = p_session_id and ws.user_id = v_user_id and ws.status = 'active' and ws.paused_at is null
  for update of ws;
  if not found then
    raise exception 'Active workout session not found or access denied' using errcode = '42501';
  end if;
  if p_scope = 'program' and not exists (
    select 1
    from public.program_workouts w
    join public.program_weeks pw on pw.id = w.week_id
    join public.programs p on p.id = pw.program_id
    where w.id = v_template_workout_id and p.owner_id = v_user_id
  ) then
    raise exception 'This workout is not linked to a program workout' using errcode = '22023';
  end if;

  foreach v_exercise_id in array p_exercise_ids loop
    -- Every exercise the caller can read that is not retired: what the exercise picker shows (#140).
    select e.name into v_name from public.exercises e where e.id = v_exercise_id and e.status is distinct from 'retired';
    if not found then
      raise exception 'Exercise not available' using errcode = '22023';
    end if;
    v_source_exercise_id := null;

    if p_scope = 'program' then
      insert into public.program_workout_exercises (workout_id, exercise_id, exercise_name_snapshot, position, superset_group, superset_rest_seconds)
        select v_template_workout_id, v_exercise_id, v_name, coalesce(max(pwe.position), 0) + 1, v_group, p_rest_seconds
        from public.program_workout_exercises pwe where pwe.workout_id = v_template_workout_id
        returning id into v_template_exercise_id;
      insert into public.program_exercise_sets (workout_exercise_id, set_number, reps)
        select v_template_exercise_id, round_number, null from generate_series(1, p_rounds) as round_number;

      for v_target in
        select sw.id
        from public.scheduled_workouts sw
        join public.user_programs up on up.id = sw.user_program_id
        where up.user_id = v_user_id
          and sw.source_program_workout_id = v_template_workout_id
          and (
            sw.id = v_scheduled_workout_id
            or (up.status in ('active', 'paused') and sw.status = 'scheduled'
                and not exists (select 1 from public.workout_sessions s where s.scheduled_workout_id = sw.id))
          )
      loop
        insert into public.scheduled_workout_exercises (scheduled_workout_id, source_program_workout_exercise_id, exercise_id, exercise_name_snapshot, position)
          select v_target.id, v_template_exercise_id, v_exercise_id, v_name, coalesce(max(swe.position), 0) + 1
          from public.scheduled_workout_exercises swe where swe.scheduled_workout_id = v_target.id
          returning id into v_planned_exercise_id;
        insert into public.scheduled_sets (scheduled_workout_exercise_id, set_number, planned_reps)
          select v_planned_exercise_id, round_number, null from generate_series(1, p_rounds) as round_number;
        if v_target.id = v_scheduled_workout_id then
          v_source_exercise_id := v_planned_exercise_id;
        end if;
      end loop;
    end if;

    -- Linked to this workout's plan when it went into the program, so it can later be moved
    -- in all such workouts too.
    insert into public.workout_session_exercises (workout_session_id, source_scheduled_workout_exercise_id, exercise_id, exercise_name_snapshot, position, superset_group, superset_rest_seconds)
      select p_session_id, v_source_exercise_id, v_exercise_id, v_name, coalesce(max(wse.position), 0) + 1, v_group, p_rest_seconds
      from public.workout_session_exercises wse where wse.workout_session_id = p_session_id
      returning id into v_id;
    insert into public.performed_sets (workout_session_exercise_id, source_scheduled_set_id, set_number, set_type)
      select v_id, ss.id, round_number, 'working'
      from generate_series(1, p_rounds) as round_number
      left join public.scheduled_sets ss on ss.scheduled_workout_exercise_id = v_source_exercise_id and ss.set_number = round_number;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end;
$$;

revoke all on function public.add_session_superset(uuid, uuid[], integer, integer, text) from public, anon;
grant execute on function public.add_session_superset(uuid, uuid[], integer, integer, text) to authenticated;
