-- Retrospective changes affect only a user's finished session, never its template or schedule.
-- IDs are assigned in the editor: if a response is lost, retrying the same draft cannot append duplicates.
create or replace function public.add_completed_workout_exercises(p_session_id uuid, p_exercises jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  item jsonb;
  s jsonb;
  v_exercise_id uuid;
  row_id uuid;
  set_id uuid;
  group_id uuid;
  rest_seconds integer;
  exercise_name text;
  n integer;
  is_done boolean;
  reps_value integer;
begin
  perform 1 from public.workout_sessions ws
    where ws.id = p_session_id and ws.user_id = auth.uid() and ws.status = 'completed' for update;
  if not found then raise exception 'Completed workout not found or access denied' using errcode = '42501'; end if;
  if jsonb_typeof(p_exercises) is distinct from 'array' or jsonb_array_length(p_exercises) not between 1 and 200 then
    raise exception 'Invalid exercise list' using errcode = '22023';
  end if;
  if (select count(distinct e->>'id') from jsonb_array_elements(p_exercises) e) <> jsonb_array_length(p_exercises) then
    raise exception 'Exercise rows must differ' using errcode = '22023';
  end if;
  -- Every superset is a group of distinct exercises with matching rounds and rest.
  if exists (
    select 1 from jsonb_array_elements(p_exercises) e
    where e->>'superset_group' is not null
    group by e->>'superset_group'
    having count(*) not between 2 and 20 or count(distinct e->>'exercise_id') <> count(*)
       or count(distinct jsonb_array_length(e->'sets')) <> 1
       or count(distinct e->>'superset_rest_seconds') <> 1
  ) then raise exception 'Invalid superset' using errcode = '22023'; end if;
  for item in select value from jsonb_array_elements(p_exercises) loop
    v_exercise_id := (item->>'exercise_id')::uuid;
    row_id := (item->>'id')::uuid;
    group_id := (item->>'superset_group')::uuid;
    rest_seconds := (item->>'superset_rest_seconds')::integer;
    if (group_id is null and rest_seconds is not null) or
       (group_id is not null and (rest_seconds is null or rest_seconds not between 0 and 3600)) then
      raise exception 'Invalid superset rest' using errcode = '22023';
    end if;
    if jsonb_typeof(item->'sets') is distinct from 'array' or jsonb_array_length(item->'sets') not between 1 and 20 then
      raise exception 'Invalid set list' using errcode = '22023';
    end if;
    select e.name into exercise_name from public.exercises e where e.id = v_exercise_id and e.status is distinct from 'retired';
    if not found then raise exception 'Exercise not available' using errcode = '22023'; end if;
    insert into public.workout_session_exercises(id, workout_session_id, exercise_id, exercise_name_snapshot, position, superset_group, superset_rest_seconds)
      select row_id, p_session_id, v_exercise_id, exercise_name, coalesce(max(wse.position), 0) + 1, group_id, rest_seconds
      from public.workout_session_exercises wse where wse.workout_session_id = p_session_id
      on conflict (id) do nothing;
    if not found and not exists (
      select 1 from public.workout_session_exercises wse where wse.id = row_id
        and wse.workout_session_id = p_session_id and wse.exercise_id = v_exercise_id
        and wse.source_scheduled_workout_exercise_id is null
        and wse.superset_group is not distinct from group_id
        and wse.superset_rest_seconds is not distinct from rest_seconds
    ) then raise exception 'Exercise row conflict' using errcode = '22023'; end if;
    n := 0;
    for s in select value from jsonb_array_elements(item->'sets') loop
      set_id := (s->>'id')::uuid;
      n := n + 1;
      is_done := coalesce((s->>'completed')::boolean, false);
      reps_value := (s->>'reps')::integer;
      if is_done and reps_value is null then raise exception 'Completed set requires repetitions' using errcode = '22023'; end if;
      insert into public.performed_sets(id, workout_session_exercise_id, set_number, set_type, weight, reps, completed, completed_at)
        values(set_id, row_id, n, 'working', (s->>'weight')::numeric, reps_value, is_done,
          case when is_done then now() else null end)
      on conflict (id) do update set weight = excluded.weight, reps = excluded.reps, completed = excluded.completed,
        completed_at = case when excluded.completed then coalesce(performed_sets.completed_at, now()) else null end, updated_at = now()
      where performed_sets.workout_session_exercise_id = excluded.workout_session_exercise_id
        and performed_sets.set_number = excluded.set_number and performed_sets.source_scheduled_set_id is null;
      if not found then raise exception 'Set row conflict' using errcode = '22023'; end if;
    end loop;
  end loop;
  return p_session_id;
end;
$$;
revoke all on function public.add_completed_workout_exercises(uuid, jsonb) from public, anon;
grant execute on function public.add_completed_workout_exercises(uuid, jsonb) to authenticated;

-- Reopen the same session, preserving its exercises, sets and already elapsed active time.
-- The unique active-session index also handles a simultaneous start on a different device.
create or replace function public.resume_completed_workout(p_session_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  session_row record;
  v_program_id uuid;
begin
  select ws.scheduled_workout_id, ws.ended_at into session_row
  from public.workout_sessions ws
  where ws.id = p_session_id and ws.user_id = auth.uid() and ws.status = 'completed' for update;
  if not found then raise exception 'Completed workout not found or access denied' using errcode = '42501'; end if;
  if session_row.ended_at is null or session_row.ended_at <= now() - interval '1 hour' or session_row.ended_at > now() then
    raise exception 'Workout resume window has expired' using errcode = '22023';
  end if;
  if exists(select 1 from public.workout_sessions ws where ws.user_id = auth.uid() and ws.status = 'active') then
    raise exception 'Another workout is already active' using errcode = '23505';
  end if;
  update public.scheduled_workouts sw set status = 'scheduled'
    where sw.id = session_row.scheduled_workout_id and sw.status = 'completed'
    returning sw.user_program_id into v_program_id;
  if not found then raise exception 'Completed scheduled workout not found' using errcode = '42501'; end if;
  -- A completed program becomes active again when its last workout is reopened. A new run of the
  -- same program is protected by user_programs_one_live_idx; all writes roll back on conflict.
  if v_program_id is not null then
    update public.user_programs up set status = 'active', completed_at = null, paused_at = null, updated_at = now()
      where up.id = v_program_id and up.user_id = auth.uid() and up.status = 'completed';
  end if;
  update public.workout_sessions ws set status = 'active', started_at = now(), ended_at = null,
    completed_on = null, paused_at = null, auto_completed = false, last_activity_at = now(),
    inactivity_reminded_at = null, updated_at = now()
    where ws.id = p_session_id;
  return p_session_id;
end;
$$;
revoke all on function public.resume_completed_workout(uuid) from public, anon;
grant execute on function public.resume_completed_workout(uuid) to authenticated;
