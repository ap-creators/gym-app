-- Issue #339: the author of an own exercise could not delete the account once another person had
-- accepted a program with it. The rows of that person point at the exercise, and the restricting
-- keys refused the whole deletion (program_workout_exercises_exercise_id_fkey).
--
-- The owner's decision (23.12.2026): the author's account is deleted, and the other person keeps the
-- exercise in the program, the calendar and the history by its name, without the author's
-- description, photos and video.
--
-- The rows of other people lose the link and take the name; everything else in them (sets, plan,
-- «как выполняю», superset, note) is not touched. The name is the one the exercise has now: running
-- workouts, results and statistics already show it, and the history of an exercise without a card is
-- gathered by the name, so all rows must have the same one.
--
-- Machines and exercise_configurations of other people are not mentioned: their guards have accepted
-- only the exercises of the base and the own ones since the tables were made.

-- 1. History rows with results of the second format are guarded against a change of the exercise.
--    Losing the link is not a change to another exercise, but only the server may do it.
create or replace function public.protect_result_exercise_v2()
returns trigger language plpgsql set search_path = ''
as $$ begin
  if new.exercise_id is null and current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if new.exercise_id is distinct from old.exercise_id and exists
    (select 1 from public.performed_sets s where s.workout_session_exercise_id=old.id and s.result_v2 is not null) then
    raise exception 'Cannot replace an exercise with saved v2 results' using errcode='23514';
  end if;
  return new;
end $$;

-- 2. The rule of 20261223130000 with the rows of other people added at the end.
create or replace function private.remove_user_training_data()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exercise record;
  v_name text;
begin
  -- Sessions with their exercises and sets: the history, the links to exercises and machines.
  delete from public.workout_sessions where user_id = old.id;
  -- The calendar: one-off workouts, then the workouts of the programs the person follows.
  delete from public.scheduled_workouts where standalone_owner_id = old.id;
  delete from public.user_programs where user_id = old.id;
  -- The person's own programs with their weeks, workouts and exercise rows.
  delete from public.programs where owner_id = old.id;
  -- The saved settings of exercises, then the machines they name.
  delete from public.exercise_configurations where owner_user_id = old.id;
  delete from public.equipment_instances where owner_user_id = old.id;

  -- What still points at the person's own exercises belongs to other people: it keeps the name.
  for v_exercise in select e.id, e.name from public.exercises e where e.owner_id = old.id loop
    v_name := coalesce(nullif(btrim(v_exercise.name), ''), 'Упражнение');
    update public.program_workout_exercises set exercise_id = null, exercise_name_snapshot = v_name where exercise_id = v_exercise.id;
    update public.scheduled_workout_exercises set exercise_id = null, exercise_name_snapshot = v_name where exercise_id = v_exercise.id;
    update public.workout_session_exercises set exercise_id = null, exercise_name_snapshot = v_name where exercise_id = v_exercise.id;
    -- A link to a program they passed on: the copy inside it names the exercise too, and accepting
    -- it would fail. The name is already there (create_program_share).
    update public.program_shares
      set program_payload = replace(program_payload::text, '"exercise_id": "' || v_exercise.id || '"', '"exercise_id": null')::jsonb
      where owner_id <> old.id and strpos(program_payload::text, v_exercise.id::text) > 0;
    update public.exercises set parent_exercise_id = null where parent_exercise_id = v_exercise.id;
  end loop;

  -- Everything else, the own exercises included, goes by «on delete cascade» from auth.users.
  return old;
end;
$$;

revoke all on function private.remove_user_training_data() from public, anon, authenticated;
