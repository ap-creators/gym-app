-- Issue #293: the plan of the workouts still to do can be changed while a workout goes on.
--
-- Before: while any workout of the program was active, the server refused every change of its
-- plan («Cannot change the schedule during an active workout», «Cannot reschedule during an active
-- workout»): moving a workout on the home card or in «График», «Сделать сегодня», skipping, undoing.
-- The owner's rule: the future workouts are edited calmly anywhere during the current one.
--
-- Now only the workout going on keeps its day and its status; a change that would move it is
-- refused with «Cannot move the workout that is going on». Its place in the order may change, as a
-- skipped workout steps in front of it (a skip never moves its day).
--
-- arrange_scheduled_workouts (used by move_scheduled_workout, do_scheduled_workout_today,
-- skip_scheduled_workouts and the undo), reschedule_scheduled_workout and
-- reschedule_scheduled_workout_scoped are the current definitions (20261216180000) with that one
-- rule changed. swap_scheduled_workouts and skip_scheduled_workout stay closed for app versions
-- still in use, and a paused program is still not resumed during a workout.

create or replace function public.arrange_scheduled_workouts(p_arrangement jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_user_program_id uuid;
  v_start_date date;
  v_rows jsonb := coalesce(p_arrangement->'workouts', '[]'::jsonb);
  v_previous jsonb;
  v_previous_places integer[];
  v_places integer[];
  v_spare integer;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;

  select up.id, up.start_date
  into v_user_program_id, v_start_date
  from public.user_programs up
  where up.id = (p_arrangement->>'user_program_id')::uuid
    and up.user_id = v_user_id
    and up.status = 'active'
  for update;
  if v_user_program_id is null then
    raise exception 'Active program participation not found' using errcode = 'P0002';
  end if;

  -- #293: the rest of the plan may change while a workout goes on; that workout keeps its day.
  if exists (
    select 1
    from jsonb_to_recordset(v_rows) as r(id uuid, scheduled_date date, status text)
    join public.scheduled_workouts sw on sw.id = r.id
    join public.workout_sessions ws on ws.scheduled_workout_id = sw.id
    where sw.user_program_id = v_user_program_id
      and ws.user_id = v_user_id
      and ws.status = 'active'
      and (r.scheduled_date, r.status) is distinct from (sw.scheduled_date, sw.status)
  ) then
    raise exception 'Cannot move the workout that is going on' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(v_rows) as r(id uuid, sequence_number integer, scheduled_date date, status text)
    where r.scheduled_date is null or r.status is null or r.status not in ('scheduled', 'skipped')
  ) then
    raise exception 'Invalid schedule arrangement' using errcode = '22023';
  end if;

  select jsonb_agg(jsonb_build_object('id', sw.id, 'sequence_number', sw.sequence_number,
           'scheduled_date', sw.scheduled_date, 'status', sw.status) order by sw.sequence_number),
         array_agg(sw.sequence_number::integer order by sw.sequence_number)
  into v_previous, v_previous_places
  from public.scheduled_workouts sw
  where sw.user_program_id = v_user_program_id
    and sw.status in ('scheduled', 'skipped')
    and sw.id in (select (item->>'id')::uuid from jsonb_array_elements(v_rows) item);

  select array_agg(r.sequence_number order by r.sequence_number)
  into v_places
  from jsonb_to_recordset(v_rows) as r(sequence_number integer);

  -- Same workouts, same set of places. Anything else means the plan has changed in the meantime.
  if v_previous_places is null or v_places is distinct from v_previous_places then
    raise exception 'Scheduled workout not found in the current plan' using errcode = 'P0002';
  end if;

  -- (user_program_id, sequence_number) is unique and checked row by row, so the workouts step
  -- aside to free numbers first. The workout of the template travels along in plan_position.
  select max(sw.sequence_number) into v_spare
  from public.scheduled_workouts sw where sw.user_program_id = v_user_program_id;

  update public.scheduled_workouts sw
  set sequence_number = v_spare + sw.sequence_number,
      plan_position = coalesce(sw.plan_position, sw.sequence_number)
  from jsonb_to_recordset(v_rows) as r(id uuid)
  where sw.id = r.id;

  update public.scheduled_workouts sw
  set sequence_number = r.sequence_number,
      plan_position = nullif(sw.plan_position, r.sequence_number),
      scheduled_date = r.scheduled_date,
      status = r.status
  from jsonb_to_recordset(v_rows) as r(id uuid, sequence_number integer, scheduled_date date, status text)
  where sw.id = r.id;

  update public.user_programs up
  set start_date = coalesce((p_arrangement->>'start_date')::date, up.start_date),
      updated_at = now()
  where up.id = v_user_program_id;

  return jsonb_build_object('user_program_id', v_user_program_id, 'start_date', v_start_date, 'workouts', v_previous);
end;
$function$;

CREATE OR REPLACE FUNCTION public.reschedule_scheduled_workout(p_scheduled_workout_id uuid, p_new_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_user_program_id uuid;
  v_program_id uuid;
  v_sequence_number integer;
  v_schedule_mode text;
  v_structure_mode text;
  v_previous_date date;
  v_current_date date := p_new_date;
  v_template_count integer;
  v_template_index integer;
  v_rest_days_after integer;
  v_isodow integer;
  v_row record;
  v_weekdays integer[];
  v_running_id uuid;
  v_running_date date;
  v_running_status text;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_new_date is null then raise exception 'New workout date is required' using errcode = '22023'; end if;
  if p_new_date < current_date then raise exception 'New workout date cannot be in the past' using errcode = '22023'; end if;

  select sw.user_program_id, sw.sequence_number, up.program_id, p.schedule_mode, p.structure_mode,
         case when p.schedule_mode = 'custom' then up.training_weekdays end
  into v_user_program_id, v_sequence_number, v_program_id, v_schedule_mode, v_structure_mode, v_weekdays
  from public.scheduled_workouts sw
  join public.user_programs up on up.id = sw.user_program_id
  join public.programs p on p.id = up.program_id
  where sw.id = p_scheduled_workout_id
    and sw.status = 'scheduled'
    and up.user_id = v_user_id
    and up.status = 'active'
  for update of sw, up;

  if v_user_program_id is null then
    raise exception 'Active scheduled workout not found' using errcode = 'P0002';
  end if;

  -- #293: the rest of the plan may change while a workout goes on; that workout keeps its day,
  -- checked before the function returns.
  select sw.id, sw.scheduled_date, sw.status
  into v_running_id, v_running_date, v_running_status
  from public.workout_sessions ws
  join public.scheduled_workouts sw on sw.id = ws.scheduled_workout_id
  where sw.user_program_id = v_user_program_id
    and ws.user_id = v_user_id
    and ws.status = 'active'
  limit 1;
  if v_running_id = p_scheduled_workout_id then
    raise exception 'Cannot move the workout that is going on' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.scheduled_workouts sw
    where sw.user_program_id = v_user_program_id
      and sw.sequence_number > v_sequence_number
      and sw.status = 'completed'
  ) then
    raise exception 'Cannot reschedule before later workout history' using errcode = '22023';
  end if;

  select max(sw.scheduled_date)
  into v_previous_date
  from public.scheduled_workouts sw
  where sw.user_program_id = v_user_program_id
    and sw.sequence_number < v_sequence_number
    and sw.status not in ('cancelled', 'skipped');

  if v_previous_date is not null and p_new_date < v_previous_date then
    raise exception 'New workout date cannot be before the previous workout' using errcode = '22023';
  end if;

  v_isodow := extract(isodow from p_new_date)::integer;
  if v_schedule_mode = 'weekly_mwf' and v_isodow not in (1, 3, 5) then
    raise exception 'Workout date must be Monday, Wednesday or Friday' using errcode = '22023';
  end if;
  if v_schedule_mode = 'weekly_tts' and v_isodow not in (2, 4, 6) then
    raise exception 'Workout date must be Tuesday, Thursday or Saturday' using errcode = '22023';
  end if;

  select count(*)
  into v_template_count
  from public.program_weeks pw
  join public.program_workouts w on w.week_id = pw.id
  where pw.program_id = v_program_id;

  for v_row in
    select sw.id, sw.sequence_number, sw.status
    from public.scheduled_workouts sw
    where sw.user_program_id = v_user_program_id
      and sw.sequence_number >= v_sequence_number
    order by sw.sequence_number
  loop
    -- A skipped workout takes no day (#223).
    continue when v_row.status = 'skipped';
    if v_row.status = 'scheduled' then
      update public.scheduled_workouts
      set scheduled_date = v_current_date
      where id = v_row.id;
    end if;

    if v_weekdays is not null then
      loop
        v_current_date := v_current_date + 1;
        exit when extract(isodow from v_current_date)::integer = any(v_weekdays);
      end loop;
    elsif v_schedule_mode = 'weekly_mwf' then
      loop
        v_current_date := v_current_date + 1;
        exit when extract(isodow from v_current_date)::integer in (1, 3, 5);
      end loop;
    elsif v_schedule_mode = 'weekly_tts' then
      loop
        v_current_date := v_current_date + 1;
        exit when extract(isodow from v_current_date)::integer in (2, 4, 6);
      end loop;
    elsif v_schedule_mode = 'cycle_2_2' then
      v_current_date := v_current_date + case when mod(v_row.sequence_number, 2) = 1 then 1 else 3 end;
    else
      v_template_index := case
        when v_structure_mode = 'cycle' and v_template_count > 0
          then mod(v_row.sequence_number - 1, v_template_count) + 1
        else v_row.sequence_number
      end;

      select numbered.rest_days_after
      into v_rest_days_after
      from (
        select row_number() over(order by pw.position, w.position)::integer as sequence_number,
               w.rest_days_after
        from public.program_weeks pw
        join public.program_workouts w on w.week_id = pw.id
        where pw.program_id = v_program_id
      ) numbered
      where numbered.sequence_number = v_template_index;

      v_current_date := v_current_date + (1 + coalesce(v_rest_days_after, 1));
    end if;
  end loop;

  update public.user_programs
  set start_date = case when v_sequence_number = 1 then p_new_date else start_date end,
      updated_at = now()
  where id = v_user_program_id and user_id = v_user_id;

  if v_running_id is not null and exists (
    select 1 from public.scheduled_workouts sw
    where sw.id = v_running_id and (sw.scheduled_date, sw.status) is distinct from (v_running_date, v_running_status)
  ) then
    raise exception 'Cannot move the workout that is going on' using errcode = '22023';
  end if;
  return p_scheduled_workout_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reschedule_scheduled_workout_scoped(p_scheduled_workout_id uuid, p_new_date date, p_scope text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_user_program_id uuid;
  v_program_id uuid;
  v_sequence_number integer;
  v_schedule_mode text;
  v_structure_mode text;
  v_current_status text;
  v_has_later_completed boolean := false;
  v_previous_date date;
  v_next_date date;
  v_current_date date := p_new_date;
  v_template_count integer;
  v_template_index integer;
  v_rest_days_after integer;
  v_isodow integer;
  v_row record;
  v_weekdays integer[];
  v_running_id uuid;
  v_running_date date;
  v_running_status text;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_new_date is null then raise exception 'New workout date is required' using errcode = '22023'; end if;
  if p_new_date < current_date then raise exception 'New workout date cannot be in the past' using errcode = '22023'; end if;
  if p_scope not in ('single', 'tail') then raise exception 'Invalid reschedule scope' using errcode = '22023'; end if;

  select sw.user_program_id, sw.sequence_number, sw.status, up.program_id, p.schedule_mode, p.structure_mode,
         case when p.schedule_mode = 'custom' then up.training_weekdays end
  into v_user_program_id, v_sequence_number, v_current_status, v_program_id, v_schedule_mode, v_structure_mode, v_weekdays
  from public.scheduled_workouts sw
  join public.user_programs up on up.id = sw.user_program_id
  join public.programs p on p.id = up.program_id
  where sw.id = p_scheduled_workout_id
    and sw.status in ('scheduled', 'skipped')
    and up.user_id = v_user_id
    and up.status = 'active'
  for update of sw, up;

  if v_user_program_id is null then
    raise exception 'Active editable workout not found' using errcode = 'P0002';
  end if;

  -- #293: the rest of the plan may change while a workout goes on; that workout keeps its day,
  -- checked before the function returns.
  select sw.id, sw.scheduled_date, sw.status
  into v_running_id, v_running_date, v_running_status
  from public.workout_sessions ws
  join public.scheduled_workouts sw on sw.id = ws.scheduled_workout_id
  where sw.user_program_id = v_user_program_id
    and ws.user_id = v_user_id
    and ws.status = 'active'
  limit 1;
  if v_running_id = p_scheduled_workout_id then
    raise exception 'Cannot move the workout that is going on' using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.scheduled_workouts sw
    where sw.user_program_id = v_user_program_id
      and sw.sequence_number > v_sequence_number
      and sw.status = 'completed'
  ) into v_has_later_completed;

  if v_current_status = 'scheduled' and v_has_later_completed then
    raise exception 'Cannot reschedule before later workout history' using errcode = '22023';
  end if;
  if p_scope = 'tail' and v_has_later_completed then
    raise exception 'Cannot reschedule before later workout history' using errcode = '22023';
  end if;

  select max(sw.scheduled_date)
  into v_previous_date
  from public.scheduled_workouts sw
  where sw.user_program_id = v_user_program_id
    and sw.sequence_number < v_sequence_number
    and sw.status not in ('cancelled', 'skipped');

  if not (v_current_status = 'skipped' and v_has_later_completed) then
    if v_previous_date is not null and p_new_date < v_previous_date then
      raise exception 'New workout date cannot be before the previous workout' using errcode = '22023';
    end if;
  end if;

  if p_scope = 'single' then
    if not (v_current_status = 'skipped' and v_has_later_completed) then
      select min(sw.scheduled_date)
      into v_next_date
      from public.scheduled_workouts sw
      where sw.user_program_id = v_user_program_id
        and sw.sequence_number > v_sequence_number
        and sw.status not in ('cancelled', 'skipped');

      if v_next_date is not null and p_new_date > v_next_date then
        raise exception 'New workout date cannot be after the next workout' using errcode = '22023';
      end if;
    end if;

    update public.scheduled_workouts
    set scheduled_date = p_new_date,
        status = 'scheduled'
    where id = p_scheduled_workout_id
      and status in ('scheduled', 'skipped');

    update public.user_programs
    set start_date = case when v_sequence_number = 1 and not v_has_later_completed then p_new_date else start_date end,
        updated_at = now()
    where id = v_user_program_id and user_id = v_user_id;

    if v_running_id is not null and exists (
      select 1 from public.scheduled_workouts sw
      where sw.id = v_running_id and (sw.scheduled_date, sw.status) is distinct from (v_running_date, v_running_status)
    ) then
      raise exception 'Cannot move the workout that is going on' using errcode = '22023';
    end if;
    return p_scheduled_workout_id;
  end if;

  v_isodow := extract(isodow from p_new_date)::integer;
  if v_schedule_mode = 'weekly_mwf' and v_isodow not in (1, 3, 5) then
    raise exception 'Workout date must be Monday, Wednesday or Friday' using errcode = '22023';
  end if;
  if v_schedule_mode = 'weekly_tts' and v_isodow not in (2, 4, 6) then
    raise exception 'Workout date must be Tuesday, Thursday or Saturday' using errcode = '22023';
  end if;

  select count(*)
  into v_template_count
  from public.program_weeks pw
  join public.program_workouts w on w.week_id = pw.id
  where pw.program_id = v_program_id;

  for v_row in
    select sw.id, sw.sequence_number, sw.status
    from public.scheduled_workouts sw
    where sw.user_program_id = v_user_program_id
      and sw.sequence_number >= v_sequence_number
    order by sw.sequence_number
  loop
    -- A skipped workout takes no day (#223).
    continue when v_row.status = 'skipped' and v_row.id <> p_scheduled_workout_id;
    if v_row.status in ('scheduled', 'skipped') then
      update public.scheduled_workouts
      set scheduled_date = v_current_date,
          status = 'scheduled'
      where id = v_row.id;
    end if;

    if v_weekdays is not null then
      loop
        v_current_date := v_current_date + 1;
        exit when extract(isodow from v_current_date)::integer = any(v_weekdays);
      end loop;
    elsif v_schedule_mode = 'weekly_mwf' then
      loop
        v_current_date := v_current_date + 1;
        exit when extract(isodow from v_current_date)::integer in (1, 3, 5);
      end loop;
    elsif v_schedule_mode = 'weekly_tts' then
      loop
        v_current_date := v_current_date + 1;
        exit when extract(isodow from v_current_date)::integer in (2, 4, 6);
      end loop;
    elsif v_schedule_mode = 'cycle_2_2' then
      v_current_date := v_current_date + case when mod(v_row.sequence_number, 2) = 1 then 1 else 3 end;
    else
      v_template_index := case
        when v_structure_mode = 'cycle' and v_template_count > 0
          then mod(v_row.sequence_number - 1, v_template_count) + 1
        else v_row.sequence_number
      end;

      select numbered.rest_days_after
      into v_rest_days_after
      from (
        select row_number() over(order by pw.position, w.position)::integer as sequence_number,
               w.rest_days_after
        from public.program_weeks pw
        join public.program_workouts w on w.week_id = pw.id
        where pw.program_id = v_program_id
      ) numbered
      where numbered.sequence_number = v_template_index;

      v_current_date := v_current_date + (1 + coalesce(v_rest_days_after, 1));
    end if;
  end loop;

  update public.user_programs
  set start_date = case when v_sequence_number = 1 then p_new_date else start_date end,
      updated_at = now()
  where id = v_user_program_id and user_id = v_user_id;

  if v_running_id is not null and exists (
    select 1 from public.scheduled_workouts sw
    where sw.id = v_running_id and (sw.scheduled_date, sw.status) is distinct from (v_running_date, v_running_status)
  ) then
    raise exception 'Cannot move the workout that is going on' using errcode = '22023';
  end if;
  return p_scheduled_workout_id;
end;
$function$;

revoke all on function public.arrange_scheduled_workouts(jsonb) from public, anon;
grant execute on function public.arrange_scheduled_workouts(jsonb) to authenticated;
revoke all on function public.reschedule_scheduled_workout(uuid, date) from public, anon;
grant execute on function public.reschedule_scheduled_workout(uuid, date) to authenticated;
revoke all on function public.reschedule_scheduled_workout_scoped(uuid, date, text) from public, anon;
grant execute on function public.reschedule_scheduled_workout_scoped(uuid, date, text) to authenticated;
