-- Swap two workouts of a running program in its schedule.
--
-- Before: the «График» tab could only move a workout to another date, and that re-laid every
-- workout after it. Doing Wednesday's workout today and today's on Wednesday was not possible.
--
-- Now swap_scheduled_workouts(a, b) makes two not-yet-done workouts of one participation trade
-- places: each takes the other's date and the other's place in the order (sequence_number).
-- Nothing else in the plan moves, and the exercises, sets and any abandoned session stay with
-- their workout. Both workouts must be planned for today or later, as a move to a past date is
-- refused everywhere else.
--
-- sequence_number has meant two things: the order of the workouts, and which template workout a
-- plan position holds (position N is template workout mod(N - 1, workouts_in_cycle) + 1). A swap
-- separates them, so the second meaning moves to the new column plan_position. NULL means "the
-- same as sequence_number", which is every workout that was never swapped.
--
-- update_program_with_schedule rebuilds not-started workouts from the template on every save of
-- the program. It now picks the template workout by plan position. Without that a save would put
-- the swapped workouts back, and after one of the two was done it would turn the other into a
-- second copy of it. The function below is the live version (20261109170000) with only these
-- steps changed; for a participation without swaps it does exactly what it did.

alter table public.scheduled_workouts add column if not exists plan_position smallint;

alter table public.scheduled_workouts drop constraint if exists scheduled_workouts_plan_position_check;
alter table public.scheduled_workouts add constraint scheduled_workouts_plan_position_check
  check (plan_position is null or plan_position > 0);

comment on column public.scheduled_workouts.plan_position is
  'Plan position that decides the template workout, once the workout was swapped with another one. NULL = sequence_number, which then only gives the order.';

create or replace function public.swap_scheduled_workouts(p_first_workout_id uuid, p_second_workout_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_user_program_id uuid;
  v_first record;
  v_second record;
  v_spare_sequence integer;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_first_workout_id is null or p_second_workout_id is null or p_first_workout_id = p_second_workout_id then
    raise exception 'Two different workouts are required' using errcode = '22023';
  end if;

  -- The participation is locked first, so two swaps of one plan run one after the other.
  select up.id
  into v_user_program_id
  from public.scheduled_workouts sw
  join public.user_programs up on up.id = sw.user_program_id
  where sw.id = p_first_workout_id
    and up.user_id = v_user_id
    and up.status = 'active'
  for update of up;

  if v_user_program_id is null then
    raise exception 'Active scheduled workout not found' using errcode = 'P0002';
  end if;

  select sw.id, sw.sequence_number, sw.scheduled_date, sw.plan_position
  into v_first
  from public.scheduled_workouts sw
  where sw.id = p_first_workout_id and sw.user_program_id = v_user_program_id and sw.status = 'scheduled'
  for update;
  if not found then
    raise exception 'Active scheduled workout not found' using errcode = 'P0002';
  end if;

  select sw.id, sw.sequence_number, sw.scheduled_date, sw.plan_position
  into v_second
  from public.scheduled_workouts sw
  where sw.id = p_second_workout_id and sw.user_program_id = v_user_program_id and sw.status = 'scheduled'
  for update;
  if not found then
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
    raise exception 'Cannot swap during an active workout' using errcode = '22023';
  end if;

  if v_first.scheduled_date < current_date or v_second.scheduled_date < current_date then
    raise exception 'Cannot swap an overdue workout' using errcode = '22023';
  end if;

  -- (user_program_id, sequence_number) is unique and checked row by row, so the first workout
  -- steps aside to a free number while the second takes its place.
  select max(sw.sequence_number) + 1
  into v_spare_sequence
  from public.scheduled_workouts sw
  where sw.user_program_id = v_user_program_id;

  update public.scheduled_workouts
  set sequence_number = v_spare_sequence
  where id = v_first.id;

  update public.scheduled_workouts
  set sequence_number = v_first.sequence_number,
      scheduled_date = v_first.scheduled_date,
      plan_position = coalesce(v_second.plan_position, v_second.sequence_number)
  where id = v_second.id;

  update public.scheduled_workouts
  set sequence_number = v_second.sequence_number,
      scheduled_date = v_second.scheduled_date,
      plan_position = coalesce(v_first.plan_position, v_first.sequence_number)
  where id = v_first.id;

  update public.user_programs
  set updated_at = now()
  where id = v_user_program_id and user_id = v_user_id;

  return p_first_workout_id;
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
  v_user_program record; v_scheduled record; v_last_fixed_sequence integer; v_last_fixed_date date; v_first_future_sequence integer; v_first_future_date date;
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
    v_last_fixed_sequence:=null; v_last_fixed_date:=null; v_first_future_sequence:=null; v_first_future_date:=null; v_new_start_date:=null;
    select sw.sequence_number,sw.scheduled_date into v_last_fixed_sequence,v_last_fixed_date from public.scheduled_workouts sw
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

revoke all on function public.swap_scheduled_workouts(uuid, uuid) from public, anon;
grant execute on function public.swap_scheduled_workouts(uuid, uuid) to authenticated;
revoke all on function public.update_program_with_schedule(uuid, jsonb) from public, anon;
grant execute on function public.update_program_with_schedule(uuid, jsonb) to authenticated;
