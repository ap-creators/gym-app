-- Issue #183: a machine belongs to one exercise, the one it was created in, and is listed only there.
-- Before, a machine was listed in every exercise that shares its way of loading (machine profile), so
-- a machine made for leg extensions also stood in the list of hip abductions.
-- Recorded sets are not touched: a set keeps the machine it was done on, whatever exercise that is.
begin;
alter table public.equipment_instances
  add column if not exists exercise_id uuid references public.exercises(id) on delete restrict;
create index if not exists equipment_instances_exercise_idx on public.equipment_instances(exercise_id);

-- Existing machines go to the exercise their characteristics were written for (the earliest, when
-- there are several): the form is filled on purpose, while a set may be recorded on a machine picked
-- by a stray tap in the old shared list. A machine without characteristics goes to the exercise of the
-- first set recorded on it; a set counts from the moment it was done, and in one workout the exercise
-- that stands higher wins. Only an exercise that is still done on this kind of machine can take it.
-- A machine that was never used has nothing to tell its exercise by: it stays without one and is
-- listed nowhere. Repeatable: a machine that already has its exercise is left alone.
update public.equipment_instances i set exercise_id=home.exercise_id
from (
  select distinct on (used.instance_id) used.instance_id, used.exercise_id
  from (
    select c.equipment_instance_id as instance_id, c.exercise_id, 0 as from_sets, c.created_at as used_at, 0 as position, 0 as set_number
      from public.exercise_configurations c where c.equipment_instance_id is not null
    union all
    select s.result_equipment_instance_id, e.exercise_id, 1, coalesce(s.completed_at,s.updated_at), e.position, s.set_number
      from public.performed_sets s
      join public.workout_session_exercises e on e.id=s.workout_session_exercise_id
      where s.result_equipment_instance_id is not null
  ) used
  join public.equipment_instances m on m.id=used.instance_id
  join public.exercise_machine_profiles p
    on p.exercise_id=used.exercise_id and p.machine_profile_id=m.machine_profile_id
  order by used.instance_id, used.from_sets, used.used_at, used.position, used.set_number, used.exercise_id
) home
where home.instance_id=i.id and i.exercise_id is null;

-- A new machine names its exercise, and the exercise must be done on this kind of machine. The
-- exercise, like the way of loading, is never rewritten: it would move the machine's history.
-- A machine left without an exercise by the step above may be given one once.
create or replace function public.equipment_instance_guard()
returns trigger language plpgsql security invoker set search_path='' as $$
declare takes_exercise boolean := TG_OP='INSERT';
begin
  if TG_OP='UPDATE' then
    if new.id is distinct from old.id or new.owner_user_id is distinct from old.owner_user_id
      or new.machine_profile_id is distinct from old.machine_profile_id then
      raise exception 'Equipment identity, owner and profile are immutable' using errcode='23514';
    end if;
    if old.exercise_id is not null and new.exercise_id is distinct from old.exercise_id then
      raise exception 'Equipment stays with its exercise' using errcode='23514';
    end if;
    takes_exercise:=old.exercise_id is null and new.exercise_id is not null;
    new.updated_at:=now();
  elsif new.exercise_id is null then
    raise exception 'Equipment needs its exercise' using errcode='23514';
  end if;
  if takes_exercise and not exists (
    select 1 from public.exercises e
    join public.exercise_machine_profiles p on p.exercise_id=e.id
    where e.id=new.exercise_id and (e.owner_id is null or e.owner_id=new.owner_user_id)
      and p.machine_profile_id=new.machine_profile_id
  ) then
    raise exception 'Exercise is not done on this kind of machine' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public.equipment_instance_guard() from public,anon,authenticated;
drop trigger if exists equipment_instance_guard on public.equipment_instances;
create trigger equipment_instance_guard before insert or update on public.equipment_instances
for each row execute function public.equipment_instance_guard();

-- A machine's characteristics are written only for its own exercise.
create or replace function public.exercise_configuration_guard()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if TG_OP='UPDATE' and (new.id is distinct from old.id or new.owner_user_id is distinct from old.owner_user_id) then
    raise exception 'Configuration identity and owner are immutable' using errcode='23514';
  end if;
  if not exists(select 1 from public.exercises e where e.id=new.exercise_id
    and (e.owner_id is null or e.owner_id=new.owner_user_id)) then
    raise exception 'Exercise is not available to this owner' using errcode='42501';
  end if;
  if new.equipment_instance_id is not null and not exists (
    select 1 from public.equipment_instances i
    join public.exercise_machine_profiles p on p.machine_profile_id=i.machine_profile_id
    where i.id=new.equipment_instance_id and i.owner_user_id=new.owner_user_id
      and p.exercise_id=new.exercise_id and i.exercise_id=new.exercise_id
  ) then
    raise exception 'Equipment must belong to this owner and to this exercise' using errcode='23514';
  end if;
  new.updated_at:=now();
  return new;
end $$;
revoke all on function public.exercise_configuration_guard() from public,anon,authenticated;
commit;
