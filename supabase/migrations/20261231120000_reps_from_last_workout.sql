-- Issue #362: the repetitions of a set come from the last workout, not from the plan of the program.
--
-- start_workout wrote the planned repetitions of every set into `reps`, the field of what was done.
-- The row of the set then showed the plan as a typed number, and the repetitions of the last workout,
-- which the app shows in grey in an empty field, were never seen. An exercise put in place of another
-- one during the workout kept those numbers too: the plan of the exercise that left.
--
-- 1. start_workout leaves `reps` empty. The plan stays in `planned_reps`, where the app reads it: the
--    empty field shows the repetitions of the last workout in grey and, with no last workout, the plan;
--    ✓ records what the field shows. Nothing else in the function changes.
-- 2. mark_scheduled_workout_completed («Отметить выполненной») filled a set with the repetitions of the
--    last workout or, without one, with the `reps` start_workout had written. It now takes the plan
--    from `planned_reps` itself, so a workout marked done is recorded as before.
--
-- A workout that is running when this is applied keeps the numbers it was started with.

create or replace function public.start_workout(p_scheduled_workout_id uuid)
 returns uuid
 language plpgsql
 set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_session_id uuid;
  v_session_exercise_id uuid;
  v_scheduled record;
  v_exercise record;
  v_set record;
  v_set_count integer;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;

  select sw.id, sw.status, sw.scheduled_date, up.status as program_status into v_scheduled
  from public.scheduled_workouts sw join public.user_programs up on up.id=sw.user_program_id
  where sw.id=p_scheduled_workout_id and up.user_id=v_user_id;
  if v_scheduled.id is null then raise exception 'Scheduled workout not found or access denied' using errcode='P0002'; end if;
  if v_scheduled.program_status <> 'active' then raise exception 'Program is not active' using errcode='22023'; end if;

  select ws.id into v_session_id from public.workout_sessions ws
  where ws.user_id=v_user_id and ws.scheduled_workout_id=p_scheduled_workout_id and ws.status='active' limit 1;
  if v_session_id is not null then return v_session_id; end if;
  if exists(select 1 from public.workout_sessions ws where ws.user_id=v_user_id and ws.status='active') then
    raise exception 'Another workout is already active' using errcode='23505';
  end if;
  if v_scheduled.scheduled_date > current_date then raise exception 'Future workout cannot be started' using errcode='22023'; end if;
  if v_scheduled.status='completed' or exists(select 1 from public.workout_sessions ws where ws.user_id=v_user_id and ws.scheduled_workout_id=p_scheduled_workout_id and ws.status='completed') then
    raise exception 'Workout is already completed' using errcode='23505';
  end if;
  if v_scheduled.status in ('skipped','cancelled') then raise exception 'Skipped or cancelled workout cannot be started' using errcode='22023'; end if;

  insert into public.workout_sessions(user_id,scheduled_workout_id,status,paused_at)
  values(v_user_id,p_scheduled_workout_id,'active',null) returning id into v_session_id;

  for v_exercise in
    select swe.id source_id, swe.exercise_id, swe.exercise_name_snapshot, swe.prescription_snapshot, swe.position
    from public.scheduled_workout_exercises swe where swe.scheduled_workout_id=p_scheduled_workout_id order by swe.position
  loop
    insert into public.workout_session_exercises(workout_session_id,source_scheduled_workout_exercise_id,exercise_id,exercise_name_snapshot,prescription_snapshot,position)
    values(v_session_id,v_exercise.source_id,v_exercise.exercise_id,v_exercise.exercise_name_snapshot,v_exercise.prescription_snapshot,v_exercise.position)
    returning id into v_session_exercise_id;
    v_set_count := 0;
    for v_set in select ss.id source_id, ss.set_number, ss.planned_reps from public.scheduled_sets ss where ss.scheduled_workout_exercise_id=v_exercise.source_id order by ss.set_number
    loop
      v_set_count := v_set_count + 1;
      insert into public.performed_sets(workout_session_exercise_id,source_scheduled_set_id,set_number,set_type,planned_reps)
      values(v_session_exercise_id,v_set.source_id,v_set.set_number,'working',v_set.planned_reps);
    end loop;
    if v_set_count=0 then insert into public.performed_sets(workout_session_exercise_id,set_number,set_type) values(v_session_exercise_id,1,'working'); end if;
  end loop;
  return v_session_id;
end;
$function$;

create or replace function public.mark_scheduled_workout_completed(p_scheduled_workout_id uuid, p_completed_on date default current_date)
 returns uuid
 language plpgsql
 set search_path to ''
as $function$
declare
  v_session uuid;
  v_row record;
  v_previous record;
  v_result_reps integer;
  v_cards uuid[];
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_completed_on is null or p_completed_on > current_date then raise exception 'Completion date cannot be in the future' using errcode='22023'; end if;
  -- The authenticated owner can retrospectively complete an already skipped
  -- workout while the program remains active. This update and the subsequent
  -- completion share one transaction, so failures leave the skip unchanged.
  update public.scheduled_workouts sw
     set status='scheduled'
    from public.user_programs up
   where sw.id=p_scheduled_workout_id
     and up.id=sw.user_program_id
     and up.user_id=(select auth.uid())
     and up.status='active'
     and sw.status='skipped';

  -- Uses all existing start-workout guards (ownership, date and single-active-session).
  v_session := public.start_workout(p_scheduled_workout_id);
  for v_row in
    select ps.id, ps.reps, ps.planned_reps, ps.set_number, e.exercise_id, e.exercise_name_snapshot
    from public.performed_sets ps
    join public.workout_session_exercises e on e.id=ps.workout_session_exercise_id
    where e.workout_session_id=v_session
  loop
    -- The card of the exercise and the cards it was recorded on before the base was rebuilt.
    v_cards := array[v_row.exercise_id] || public.exercise_predecessor_ids(v_row.exercise_id);
    select old_set.weight,old_set.reps into v_previous
    from public.performed_sets old_set
    join public.workout_session_exercises old_ex on old_ex.id=old_set.workout_session_exercise_id
    join public.workout_sessions old_ws on old_ws.id=old_ex.workout_session_id
    where old_ws.user_id=(select auth.uid()) and old_ws.status='completed' and old_ws.id<>v_session
      and old_set.set_number=v_row.set_number and old_set.set_type='working' and old_set.completed=true
      and ((v_row.exercise_id is not null and old_ex.exercise_id=any(v_cards))
        or (v_row.exercise_id is null and old_ex.exercise_id is null and old_ex.exercise_name_snapshot=v_row.exercise_name_snapshot))
    order by old_ws.ended_at desc, (old_ex.exercise_id is not distinct from v_row.exercise_id) desc limit 1;
    v_result_reps:=coalesce(v_previous.reps,v_row.reps,v_row.planned_reps);
    update public.performed_sets
    set weight=v_previous.weight,reps=v_result_reps,completed=(v_result_reps is not null),
        completed_at=case when v_result_reps is not null then now() else null end
    where id=v_row.id;
    v_previous:=null;
  end loop;
  perform public.complete_workout(v_session);
  update public.workout_sessions set completed_on=p_completed_on where id=v_session and user_id=(select auth.uid());
  return v_session;
end;
$function$;
