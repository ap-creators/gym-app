-- Issues #202, #279, #281: replacing an exercise during a workout.
--
-- 1. «Вернуть» (#279). A replacement overwrote the exercise of the row with its plan, note and
--    settings, and nothing remembered what stood there. A replacement now keeps the exercise that
--    leaves in replaced_from as
--    { exercise_id, exercise_name_snapshot, prescription_snapshot, note, configuration, replaced_from },
--    the inner replaced_from being what the row kept before. «Вернуть» goes one step back (the
--    owner's choice): it writes those values to the row again, the inner record included, so the
--    step before it is offered next. A row that was never replaced has null. The column is written
--    by the person's own client through the update the table already allows them.
alter table public.workout_session_exercises
  add column if not exists replaced_from jsonb;
alter table public.workout_session_exercises
  drop constraint if exists workout_session_exercises_replaced_from_check;
alter table public.workout_session_exercises
  add constraint workout_session_exercises_replaced_from_check
  check (replaced_from is null or jsonb_typeof(replaced_from) = 'object');

-- 2. The stand-ins a replacement offers put first what the person has already done (#202): the
--    equipment for it is surely in their gym. One short answer instead of reading every past
--    workout on the phone: the exercises of the caller's own sessions with a completed set.
create or replace function public.performed_exercise_ids()
returns setof uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct wse.exercise_id
  from public.workout_session_exercises wse
  join public.workout_sessions ws on ws.id = wse.workout_session_id
  where ws.user_id = (select auth.uid())
    and wse.exercise_id is not null
    and exists (
      select 1 from public.performed_sets ps
      where ps.workout_session_exercise_id = wse.id and ps.completed
    );
$$;

revoke all on function public.performed_exercise_ids() from public, anon;
grant execute on function public.performed_exercise_ids() to authenticated;
