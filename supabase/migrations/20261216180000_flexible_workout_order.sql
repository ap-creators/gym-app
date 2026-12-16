-- Issue #223: change the order of the workouts of a running program.
--
-- Before: a skipped workout kept its day. After skipping today's workout the next one could not
-- be started at once («Future workout cannot be started»), and after two skips in a row it could
-- not even be moved to today, because the date of a skipped workout closed the way. Dropping one
-- kind of workout from the rest of the program meant skipping its repeats one by one.
--
-- Now the workouts still to do are a queue that stands on the dates of the plan:
--   move_scheduled_workout      puts a workout in the place of another one; the ones between them
--                               shift by one, the dates stay;
--   do_scheduled_workout_today  puts a workout on today: the first place of the queue when today
--                               has a workout, otherwise only this workout moves;
--   skip_scheduled_workouts     skips one or several workouts, the rest move up to the freed
--                               dates, so the program ends earlier;
--   arrange_scheduled_workouts  writes a new arrangement and returns the previous one. The three
--                               functions above use it, and the app calls it to undo them.
--
-- "Today" is the day of the phone (p_today): the server lives in UTC, a few hours behind.
-- A skipped workout steps in front of the queue in the order of the plan, next to the history.
--
-- reschedule_scheduled_workout, reschedule_scheduled_workout_scoped and
-- update_program_with_schedule are the current definitions (20261127120000, 20261129170000) with
-- one rule changed: a skipped workout takes no day and stands in nobody's way.
-- swap_scheduled_workouts and skip_scheduled_workout stay for app versions still in use.

-- The arrangement of some workouts of one active participation:
--   {"user_program_id": uuid, "start_date": date, "workouts": [{"id", "sequence_number", "scheduled_date", "status"}]}
-- The workouts must be still to do or skipped and may only trade their places in the order.
-- Returns the same workouts as they were, in the same form: passing that back is the undo.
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

  if exists (
    select 1
    from public.workout_sessions ws
    join public.scheduled_workouts sw on sw.id = ws.scheduled_workout_id
    where sw.user_program_id = v_user_program_id
      and ws.user_id = v_user_id
      and ws.status = 'active'
  ) then
    raise exception 'Cannot change the schedule during an active workout' using errcode = '22023';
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

create or replace function public.move_scheduled_workout(p_workout_id uuid, p_target_id uuid, p_today date default current_date)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_user_program_id uuid;
  v_ids uuid[];
  v_places integer[];
  v_dates date[];
  v_target integer;
  v_rows jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'Invalid current date' using errcode = '22023';
  end if;
  if p_workout_id is null or p_target_id is null or p_workout_id = p_target_id then
    raise exception 'Two different workouts are required' using errcode = '22023';
  end if;

  select up.id
  into v_user_program_id
  from public.scheduled_workouts sw
  join public.user_programs up on up.id = sw.user_program_id
  where sw.id = p_workout_id and up.user_id = v_user_id and up.status = 'active'
  for update of up;

  if exists (
    select 1 from public.scheduled_workouts sw
    where sw.user_program_id = v_user_program_id and sw.id in (p_workout_id, p_target_id)
      and sw.status = 'scheduled' and sw.scheduled_date < p_today
  ) then
    raise exception 'Cannot move an overdue workout' using errcode = '22023';
  end if;

  select array_agg(sw.id order by sw.scheduled_date, sw.sequence_number),
         array_agg(sw.sequence_number::integer order by sw.sequence_number),
         array_agg(sw.scheduled_date order by sw.scheduled_date, sw.sequence_number)
  into v_ids, v_places, v_dates
  from public.scheduled_workouts sw
  where sw.user_program_id = v_user_program_id and sw.status = 'scheduled' and sw.scheduled_date >= p_today;

  v_target := array_position(v_ids, p_target_id);
  if v_target is null or array_position(v_ids, p_workout_id) is null then
    raise exception 'Active scheduled workout not found' using errcode = 'P0002';
  end if;

  v_ids := array_remove(v_ids, p_workout_id);
  v_ids := v_ids[1:v_target - 1] || p_workout_id || v_ids[v_target:];

  select jsonb_agg(jsonb_build_object('id', item.id, 'sequence_number', v_places[item.place],
    'scheduled_date', v_dates[item.place], 'status', 'scheduled'))
  into v_rows
  from unnest(v_ids) with ordinality as item(id, place);

  return public.arrange_scheduled_workouts(jsonb_build_object('user_program_id', v_user_program_id, 'workouts', v_rows));
end;
$function$;

create or replace function public.do_scheduled_workout_today(p_workout_id uuid, p_today date default current_date)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_user_program_id uuid;
  v_start_date date;
  v_date date;
  v_first_id uuid;
  v_first_date date;
  v_rows jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'Invalid current date' using errcode = '22023';
  end if;

  select up.id, up.start_date
  into v_user_program_id, v_start_date
  from public.scheduled_workouts sw
  join public.user_programs up on up.id = sw.user_program_id
  where sw.id = p_workout_id and up.user_id = v_user_id and up.status = 'active'
  for update of up;

  select sw.scheduled_date into v_date
  from public.scheduled_workouts sw
  where sw.id = p_workout_id and sw.user_program_id = v_user_program_id and sw.status = 'scheduled';
  if v_date is null then
    raise exception 'Active scheduled workout not found' using errcode = 'P0002';
  end if;

  select sw.id, sw.scheduled_date into v_first_id, v_first_date
  from public.scheduled_workouts sw
  where sw.user_program_id = v_user_program_id and sw.status = 'scheduled' and sw.scheduled_date >= p_today
  order by sw.scheduled_date, sw.sequence_number
  limit 1;

  -- Today has a workout: the chosen one takes its place and the others shift by one.
  if v_date > p_today and v_first_date = p_today then
    return public.move_scheduled_workout(p_workout_id, v_first_id, p_today);
  end if;

  -- Today is free, or the chosen workout is overdue: only it moves. It stands after the workouts
  -- left undone and before the rest, so the order still follows the dates.
  select jsonb_agg(jsonb_build_object('id', queue.id, 'sequence_number', queue.place,
    'scheduled_date', queue.new_date, 'status', 'scheduled'))
  into v_rows
  from (
    select item.id, item.new_date,
      (array_agg(item.sequence_number) over (order by item.sequence_number rows between unbounded preceding and unbounded following))[
        row_number() over (order by item.new_date, (item.id = p_workout_id) desc, item.sequence_number)] as place
    from (
      select sw.id, sw.sequence_number::integer as sequence_number,
        case when sw.id = p_workout_id then p_today else sw.scheduled_date end as new_date
      from public.scheduled_workouts sw
      where sw.user_program_id = v_user_program_id and sw.status = 'scheduled'
    ) item
  ) queue;

  return public.arrange_scheduled_workouts(jsonb_build_object('user_program_id', v_user_program_id,
    'start_date', least(v_start_date, p_today), 'workouts', v_rows));
end;
$function$;

-- Returns {"finished": boolean, "undo": arrangement}. Skipping the last workout finishes the
-- program, as it did before; that is not undone from the schedule, so "undo" is then null.
create or replace function public.skip_scheduled_workouts(p_workout_ids uuid[], p_today date default current_date)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_user_program_id uuid;
  v_found integer;
  v_rows jsonb;
  v_previous jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'Invalid current date' using errcode = '22023';
  end if;

  select up.id
  into v_user_program_id
  from public.scheduled_workouts sw
  join public.user_programs up on up.id = sw.user_program_id
  where sw.id = p_workout_ids[1] and up.user_id = v_user_id and up.status = 'active'
  for update of up;

  select count(*) into v_found
  from public.scheduled_workouts sw
  where sw.user_program_id = v_user_program_id and sw.status = 'scheduled' and sw.id = any(p_workout_ids);
  if v_found = 0 or v_found <> (select count(distinct id) from unnest(p_workout_ids) id) then
    raise exception 'Active scheduled workout not found' using errcode = 'P0002';
  end if;

  with queue as (
    select sw.id, sw.sequence_number::integer as sequence_number, sw.scheduled_date, sw.id = any(p_workout_ids) as skipped
    from public.scheduled_workouts sw
    where sw.user_program_id = v_user_program_id and sw.status = 'scheduled' and sw.scheduled_date >= p_today
  ), slots as (
    select array_agg(sequence_number order by sequence_number) as places,
           array_agg(scheduled_date order by scheduled_date, sequence_number) as dates
    from queue
  ), arranged as (
    select queue.id, queue.skipped,
      row_number() over (order by queue.skipped desc, queue.scheduled_date, queue.sequence_number) as place,
      row_number() over (partition by queue.skipped order by queue.scheduled_date, queue.sequence_number) as turn
    from queue
  )
  select jsonb_agg(item) into v_rows
  from (
    -- The skipped ones first, the rest after them from the earliest date on.
    select jsonb_build_object('id', arranged.id, 'sequence_number', slots.places[arranged.place],
      'scheduled_date', case when arranged.skipped then slots.dates[1] else slots.dates[arranged.turn] end,
      'status', case when arranged.skipped then 'skipped' else 'scheduled' end) as item
    from arranged cross join slots
    union all
    -- A workout whose day has passed stays on it: it frees no day for the others.
    select jsonb_build_object('id', sw.id, 'sequence_number', sw.sequence_number, 'scheduled_date', sw.scheduled_date, 'status', 'skipped')
    from public.scheduled_workouts sw
    where sw.user_program_id = v_user_program_id and sw.status = 'scheduled'
      and sw.scheduled_date < p_today and sw.id = any(p_workout_ids)
  ) rows;

  v_previous := public.arrange_scheduled_workouts(jsonb_build_object('user_program_id', v_user_program_id, 'workouts', v_rows));

  if not exists (
    select 1 from public.scheduled_workouts sw
    where sw.user_program_id = v_user_program_id and sw.status = 'scheduled'
  ) then
    update public.user_programs
    set status = 'completed', completed_at = now(), updated_at = now()
    where id = v_user_program_id and user_id = v_user_id;
    return jsonb_build_object('finished', true, 'undo', null);
  end if;

  return jsonb_build_object('finished', false, 'undo', v_previous);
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

  if exists (
    select 1
    from public.workout_sessions ws
    join public.scheduled_workouts sw on sw.id = ws.scheduled_workout_id
    where sw.user_program_id = v_user_program_id
      and ws.user_id = v_user_id
      and ws.status = 'active'
  ) then
    raise exception 'Cannot reschedule during an active workout' using errcode = '22023';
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

  if exists (
    select 1
    from public.workout_sessions ws
    join public.scheduled_workouts sw on sw.id = ws.scheduled_workout_id
    where sw.user_program_id = v_user_program_id
      and ws.user_id = v_user_id
      and ws.status = 'active'
  ) then
    raise exception 'Cannot reschedule during an active workout' using errcode = '22023';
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

  return p_scheduled_workout_id;
end;
$function$;

create or replace function public.update_program_with_schedule(p_program_id uuid, p_program jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid:=auth.uid(); v_program_id uuid; v_schedule_mode text:=coalesce(nullif(btrim(p_program->>'schedule_mode'),''),'custom');
  v_user_program record; v_scheduled record; v_last_fixed_sequence integer; v_last_fixed_date date; v_last_fixed_status text; v_first_future_sequence integer; v_first_future_date date;
  v_current_date date; v_new_start_date date; v_rest_days_after integer; v_template_count integer; v_template_index integer; v_structure_mode text;
  v_cycle_repeat_count integer; v_plan_size integer; v_template_ids uuid[]; v_template_names text[]; v_template_weeks smallint[];
  v_not_started uuid[]; v_tail_date date; v_weekdays integer[]; v_position integer; v_sequence integer;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if v_schedule_mode not in ('custom','weekly_mwf','weekly_tts','cycle_2_2') then raise exception 'Invalid schedule mode' using errcode='22023'; end if;
  v_program_id:=public.update_program_with_structure(p_program_id,p_program);
  update public.programs set schedule_mode=v_schedule_mode,updated_at=now() where id=v_program_id and owner_id=v_user_id;
  if not found then raise exception 'Program not found or access denied' using errcode='42501'; end if;
  select structure_mode,cycle_repeat_count into v_structure_mode,v_cycle_repeat_count from public.programs where id=v_program_id;
  -- A preset rhythm chosen in the editor (Пн·Ср·Пт, Вт·Чт·Сб, 2/2) replaces the weekdays chosen when joining.
  if v_schedule_mode<>'custom' then
    update public.user_programs set training_weekdays=null,updated_at=now()
    where user_id=v_user_id and program_id=v_program_id and status in ('active','paused') and training_weekdays is not null;
  end if;

  -- The rewritten template in plan order: element i is template workout i.
  select array_agg(w.id order by pw.position,w.position),array_agg(w.name order by pw.position,w.position),array_agg(pw.week_number order by pw.position,w.position)
  into v_template_ids,v_template_names,v_template_weeks
  from public.program_weeks pw join public.program_workouts w on w.week_id=pw.id where pw.program_id=v_program_id;
  v_template_count:=coalesce(cardinality(v_template_ids),0);
  v_plan_size:=case when v_structure_mode='cycle' then v_template_count*greatest(1,coalesce(v_cycle_repeat_count,1)) else v_template_count end;

  for v_user_program in select up.id,up.start_date,up.training_weekdays from public.user_programs up where up.user_id=v_user_id and up.program_id=v_program_id and up.status in ('active','paused') loop
    if v_template_count>0 then
      -- Workouts removed from the cycle: drop not-started plan positions past the new plan size.
      -- A swapped workout keeps its plan position, so that decides, not its place in the order.
      delete from public.scheduled_workouts sw
      where sw.user_program_id=v_user_program.id and sw.status='scheduled' and coalesce(sw.plan_position,sw.sequence_number)>v_plan_size
        and not exists(select 1 from public.workout_sessions ws where ws.scheduled_workout_id=sw.id);

      -- Workouts added to the cycle: create the missing plan positions. The date pass below places them.
      select greatest(current_date,coalesce(max(sw.scheduled_date),current_date)) into v_tail_date
      from public.scheduled_workouts sw where sw.user_program_id=v_user_program.id;
      for v_position in
        select n from generate_series(1,v_plan_size) n
        where not exists(select 1 from public.scheduled_workouts sw where sw.user_program_id=v_user_program.id and coalesce(sw.plan_position,sw.sequence_number)=n)
        order by n
      loop
        -- The new workout takes its own place in the order. Only after a swap can that place be taken: then it goes to the end.
        select case when bool_or(sw.sequence_number=v_position) then max(sw.sequence_number)+1 else v_position end into v_sequence
        from public.scheduled_workouts sw where sw.user_program_id=v_user_program.id;
        v_template_index:=case when v_structure_mode='cycle' then mod(v_position-1,v_template_count)+1 else v_position end;
        insert into public.scheduled_workouts(user_program_id,source_program_workout_id,sequence_number,plan_position,week_number,cycle_number,workout_name,scheduled_date,status)
        values(v_user_program.id,v_template_ids[v_template_index],v_sequence::smallint,nullif(v_position,v_sequence)::smallint,
          case when v_structure_mode='cycle' then ((v_position-1)/v_template_count+1)::smallint else v_template_weeks[v_template_index] end,
          case when v_structure_mode='cycle' then ((v_position-1)/v_template_count+1)::smallint end,
          v_template_names[v_template_index],v_tail_date,'scheduled');
      end loop;

      -- Rebuild every not-started workout from its template workout. Row IDs stay the same.
      -- The template workout comes from the plan position, so swapped workouts stay swapped.
      select coalesce(array_agg(sw.id),'{}') into v_not_started
      from public.scheduled_workouts sw
      where sw.user_program_id=v_user_program.id and sw.status='scheduled'
        and not exists(select 1 from public.workout_sessions ws where ws.scheduled_workout_id=sw.id);

      update public.scheduled_workouts sw
      set source_program_workout_id=v_template_ids[plan.template_index],
          workout_name=v_template_names[plan.template_index],
          week_number=coalesce(plan.cycle_number,v_template_weeks[plan.template_index]),
          cycle_number=plan.cycle_number
      from (
        select s.id,
          case when v_structure_mode='cycle' then mod(coalesce(s.plan_position,s.sequence_number)-1,v_template_count)+1 else coalesce(s.plan_position,s.sequence_number) end template_index,
          case when v_structure_mode='cycle' then ((coalesce(s.plan_position,s.sequence_number)-1)/v_template_count+1)::smallint end cycle_number
        from public.scheduled_workouts s where s.id=any(v_not_started)
      ) plan
      where sw.id=plan.id;

      delete from public.scheduled_workout_exercises swe where swe.scheduled_workout_id=any(v_not_started);
      insert into public.scheduled_workout_exercises(scheduled_workout_id,source_program_workout_exercise_id,exercise_id,exercise_name_snapshot,prescription_snapshot,position)
      select sw.id,pwe.id,pwe.exercise_id,pwe.exercise_name_snapshot,pwe.prescription_snapshot,pwe.position
      from public.scheduled_workouts sw join public.program_workout_exercises pwe on pwe.workout_id=sw.source_program_workout_id
      where sw.id=any(v_not_started);
      insert into public.scheduled_sets(scheduled_workout_exercise_id,set_number,planned_reps)
      select swe.id,pes.set_number,pes.reps
      from public.scheduled_workout_exercises swe join public.program_exercise_sets pes on pes.workout_exercise_id=swe.source_program_workout_exercise_id
      where swe.scheduled_workout_id=any(v_not_started);

      -- A shorter plan may leave nothing to do: finish the participation the way skip and complete do.
      if not exists(select 1 from public.scheduled_workouts sw where sw.user_program_id=v_user_program.id and sw.status='scheduled') then
        update public.user_programs set status='completed',completed_at=now(),updated_at=now() where id=v_user_program.id and user_id=v_user_id;
        continue;
      end if;
    end if;

    -- Joined on chosen weekdays: the remaining workouts stay on those weekdays instead of rest_days_after.
    v_weekdays:=case when v_schedule_mode='custom' then v_user_program.training_weekdays end;
    v_last_fixed_sequence:=null; v_last_fixed_date:=null; v_last_fixed_status:=null; v_first_future_sequence:=null; v_first_future_date:=null; v_new_start_date:=null;
    select sw.sequence_number,sw.scheduled_date,sw.status into v_last_fixed_sequence,v_last_fixed_date,v_last_fixed_status from public.scheduled_workouts sw
    where sw.user_program_id=v_user_program.id and (sw.scheduled_date<current_date or sw.status in ('completed','skipped')) order by sw.sequence_number desc limit 1;
    select sw.sequence_number,sw.scheduled_date into v_first_future_sequence,v_first_future_date from public.scheduled_workouts sw
    where sw.user_program_id=v_user_program.id and sw.status='scheduled' and sw.scheduled_date>=current_date and (v_last_fixed_sequence is null or sw.sequence_number>v_last_fixed_sequence)
    order by sw.sequence_number limit 1;
    if v_first_future_sequence is null then continue; end if;

    if v_last_fixed_sequence is null then
      v_current_date:=case when v_first_future_sequence=1 then greatest(v_user_program.start_date,current_date) else greatest(v_first_future_date,current_date) end;
    else
      v_current_date:=v_last_fixed_date;
      if v_weekdays is not null then v_current_date:=greatest(v_current_date,current_date-1); loop v_current_date:=v_current_date+1; exit when extract(isodow from v_current_date)::integer=any(v_weekdays); end loop;
      elsif v_schedule_mode='weekly_mwf' then loop v_current_date:=v_current_date+1; exit when extract(isodow from v_current_date)::integer in (1,3,5); end loop;
      elsif v_schedule_mode='weekly_tts' then loop v_current_date:=v_current_date+1; exit when extract(isodow from v_current_date)::integer in (2,4,6); end loop;
      elsif v_schedule_mode='cycle_2_2' then v_current_date:=v_current_date+case when mod(v_last_fixed_sequence,2)=1 then 1 else 3 end;
      else
        v_template_index:=case when v_structure_mode='cycle' and v_template_count>0 then mod(v_last_fixed_sequence-1,v_template_count)+1 else v_last_fixed_sequence end;
        select numbered.rest_days_after into v_rest_days_after from (
          select row_number() over(order by pw.position,w.position)::integer sequence_number,w.rest_days_after
          from public.program_weeks pw join public.program_workouts w on w.week_id=pw.id where pw.program_id=v_program_id
        ) numbered where numbered.sequence_number=v_template_index;
        v_current_date:=v_current_date+(1+coalesce(v_rest_days_after,1));
      end if;
      -- After a skip the next workout has moved up to the freed day: a save must not push it off again (#223).
      if v_last_fixed_status='skipped' and v_first_future_date<v_current_date then v_current_date:=v_first_future_date; end if;
      if v_current_date<current_date then v_current_date:=current_date; end if;
    end if;
    if v_schedule_mode='weekly_mwf' then while extract(isodow from v_current_date)::integer not in (1,3,5) loop v_current_date:=v_current_date+1; end loop;
    elsif v_schedule_mode='weekly_tts' then while extract(isodow from v_current_date)::integer not in (2,4,6) loop v_current_date:=v_current_date+1; end loop; end if;
    v_new_start_date:=v_current_date;

    for v_scheduled in select sw.id,sw.sequence_number from public.scheduled_workouts sw where sw.user_program_id=v_user_program.id and sw.status='scheduled' and sw.sequence_number>=v_first_future_sequence order by sw.sequence_number loop
      update public.scheduled_workouts set scheduled_date=v_current_date where id=v_scheduled.id;
      if v_weekdays is not null then loop v_current_date:=v_current_date+1; exit when extract(isodow from v_current_date)::integer=any(v_weekdays); end loop;
      elsif v_schedule_mode='weekly_mwf' then loop v_current_date:=v_current_date+1; exit when extract(isodow from v_current_date)::integer in (1,3,5); end loop;
      elsif v_schedule_mode='weekly_tts' then loop v_current_date:=v_current_date+1; exit when extract(isodow from v_current_date)::integer in (2,4,6); end loop;
      elsif v_schedule_mode='cycle_2_2' then v_current_date:=v_current_date+case when mod(v_scheduled.sequence_number,2)=1 then 1 else 3 end;
      else
        v_template_index:=case when v_structure_mode='cycle' and v_template_count>0 then mod(v_scheduled.sequence_number-1,v_template_count)+1 else v_scheduled.sequence_number end;
        select numbered.rest_days_after into v_rest_days_after from (
          select row_number() over(order by pw.position,w.position)::integer sequence_number,w.rest_days_after
          from public.program_weeks pw join public.program_workouts w on w.week_id=pw.id where pw.program_id=v_program_id
        ) numbered where numbered.sequence_number=v_template_index;
        v_current_date:=v_current_date+(1+coalesce(v_rest_days_after,1));
      end if;
    end loop;
    update public.user_programs set start_date=case when v_first_future_sequence=1 then v_new_start_date else start_date end,updated_at=now() where id=v_user_program.id;
  end loop;
  return v_program_id;
end;
$function$;

revoke all on function public.arrange_scheduled_workouts(jsonb) from public, anon;
grant execute on function public.arrange_scheduled_workouts(jsonb) to authenticated;
revoke all on function public.move_scheduled_workout(uuid, uuid, date) from public, anon;
grant execute on function public.move_scheduled_workout(uuid, uuid, date) to authenticated;
revoke all on function public.do_scheduled_workout_today(uuid, date) from public, anon;
grant execute on function public.do_scheduled_workout_today(uuid, date) to authenticated;
revoke all on function public.skip_scheduled_workouts(uuid[], date) from public, anon;
grant execute on function public.skip_scheduled_workouts(uuid[], date) to authenticated;
revoke all on function public.reschedule_scheduled_workout(uuid, date) from public, anon;
grant execute on function public.reschedule_scheduled_workout(uuid, date) to authenticated;
revoke all on function public.reschedule_scheduled_workout_scoped(uuid, date, text) from public, anon;
grant execute on function public.reschedule_scheduled_workout_scoped(uuid, date, text) to authenticated;
revoke all on function public.update_program_with_schedule(uuid, jsonb) from public, anon;
grant execute on function public.update_program_with_schedule(uuid, jsonb) to authenticated;
