-- Issue #178: what an exercise is done with (a barbell, dumbbells, a Smith machine) is chosen in
-- «Настройки выполнения» of the exercise card. The base keeps a card for every implement, with its own
-- clips, technique, machines and past results; the cards of one movement are shown as one exercise
-- (`src/lib/exerciseImplements.js`), and the choice moves the row of the workout to another of them.
--
-- Unlike a replacement, the row keeps its plan and its note: the exercise is the same, only the
-- implement differs. The settings start again from `p_configuration` (the implement of a card that
-- asks it by an axis of its own, else nothing): a grip of a barbell says nothing about a kettlebell, and
-- the machine of the card that leaves is not a machine of the new one.
--
-- A choice is remembered like the other settings of a program's exercise: the same exercise of the
-- program and of its workouts that have not started moves to the chosen card too, so the next workout
-- opens with what was used last. A one-off workout, or an exercise added during the workout, has no
-- plan to change.
-- Security invoker: every row is reached through the caller's own policies.
create or replace function public.change_session_exercise_implement(
  p_session_exercise_id uuid,
  p_exercise_id uuid,
  p_configuration jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_current uuid;
  v_planned_id uuid;
  v_user_program_id uuid;
  v_program_exercise_id uuid;
  v_name text;
  v_configuration jsonb := coalesce(p_configuration, '{}'::jsonb);
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if jsonb_typeof(v_configuration) <> 'object' then
    raise exception 'Settings must be an object' using errcode = '22023';
  end if;

  select wse.exercise_id, wse.source_scheduled_workout_exercise_id, sw.user_program_id
    into v_current, v_planned_id, v_user_program_id
  from public.workout_session_exercises wse
  join public.workout_sessions ws on ws.id = wse.workout_session_id
  left join public.scheduled_workouts sw on sw.id = ws.scheduled_workout_id
  where wse.id = p_session_exercise_id
    and ws.user_id = v_user_id
    and ws.status = 'active';
  if not found then
    raise exception 'Exercise of an active workout not found or access denied' using errcode = 'P0002';
  end if;

  select e.name into v_name
  from public.exercises e
  where e.id = p_exercise_id and e.owner_id is null and e.status <> 'retired';
  if v_name is null then
    raise exception 'Exercise of the shared base not found' using errcode = 'P0002';
  end if;
  if v_current = p_exercise_id then
    return p_session_exercise_id;
  end if;

  update public.workout_session_exercises
  set exercise_id = p_exercise_id,
      exercise_name_snapshot = v_name,
      configuration = v_configuration
  where id = p_session_exercise_id;

  if v_planned_id is null or v_user_program_id is null then
    return p_session_exercise_id;
  end if;

  select swe.source_program_workout_exercise_id into v_program_exercise_id
  from public.scheduled_workout_exercises swe
  where swe.id = v_planned_id;
  if v_program_exercise_id is null then
    return p_session_exercise_id;
  end if;

  update public.program_workout_exercises
  set exercise_id = p_exercise_id,
      exercise_name_snapshot = v_name,
      configuration = v_configuration
  where id = v_program_exercise_id
    and exercise_id = v_current;

  update public.scheduled_workout_exercises swe
  set exercise_id = p_exercise_id,
      exercise_name_snapshot = v_name,
      configuration = v_configuration
  from public.scheduled_workouts sw
  where sw.id = swe.scheduled_workout_id
    and sw.user_program_id = v_user_program_id
    and sw.status = 'scheduled'
    and swe.source_program_workout_exercise_id = v_program_exercise_id
    and swe.exercise_id = v_current
    and not exists (select 1 from public.workout_sessions ws where ws.scheduled_workout_id = sw.id);

  return p_session_exercise_id;
end;
$function$;

revoke all on function public.change_session_exercise_implement(uuid, uuid, jsonb) from public, anon;
grant execute on function public.change_session_exercise_implement(uuid, uuid, jsonb) to authenticated;
