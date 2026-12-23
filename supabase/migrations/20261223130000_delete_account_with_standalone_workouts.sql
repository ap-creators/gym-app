-- Issue #313: the account of some people could not be deleted, the server refused every time.
--
-- 1. A person who has ever started «Разовая тренировка». scheduled_workouts.standalone_owner_id
--    pointed at auth.users without a delete rule, so the user could not be removed while a
--    one-off workout of theirs existed. Those workouts now leave with the account, like
--    every other table of the person.
alter table public.scheduled_workouts
  drop constraint if exists scheduled_workouts_standalone_owner_id_fkey;
alter table public.scheduled_workouts
  add constraint scheduled_workouts_standalone_owner_id_fkey
  foreign key (standalone_owner_id) references auth.users(id) on delete cascade;

-- 2. A person whose own exercise stands in their program or workout, or who recorded a set on
--    their own machine. The exercise and the machine leave with the account in the first step,
--    the rows that point at them (program_workout_exercises, scheduled_workout_exercises,
--    workout_session_exercises, performed_sets) only some steps later, through the program or
--    the session. In between the restricting foreign keys of those rows refuse the deletion.
--    Those keys stay: they are what keeps a used exercise from being deleted on an ordinary day.
--    Instead the person's training data is removed first, in an order no key objects to, in
--    the same transaction as the user: if the deletion fails, nothing is gone.
create schema if not exists private;

create or replace function private.remove_user_training_data()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
  -- Everything else, the own exercises included, goes by «on delete cascade» from auth.users.
  return old;
end;
$$;

revoke all on function private.remove_user_training_data() from public, anon, authenticated;

drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted
before delete on auth.users
for each row execute function private.remove_user_training_data();
