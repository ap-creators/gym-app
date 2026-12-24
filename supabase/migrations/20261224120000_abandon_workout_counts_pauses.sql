-- The time of an interrupted workout counts its pauses the way finishing does. A pause adds the time before it
-- to active_duration_seconds and a resume moves started_at to now, so the earlier «the larger of the two»
-- counted a pause as training or lost what was done before it. Nothing else in the function changes.
create or replace function public.abandon_workout(p_workout_session_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_scheduled_workout_id uuid;
  v_user_program_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.workout_sessions ws
  set status = 'abandoned',
      ended_at = now(),
      -- A pause has already added the time before it and a resume moved started_at: only a session
      -- that is running still has a stretch to add.
      active_duration_seconds = ws.active_duration_seconds
        + case when ws.paused_at is null then greatest(0, floor(extract(epoch from (now() - ws.started_at)))::integer) else 0 end,
      paused_at = null,
      updated_at = now()
  where ws.id = p_workout_session_id
    and ws.user_id = v_user_id
    and ws.status = 'active'
  returning ws.scheduled_workout_id into v_scheduled_workout_id;

  if v_scheduled_workout_id is null then
    raise exception 'Active workout session not found or access denied' using errcode = 'P0002';
  end if;

  update public.scheduled_workouts sw
  set status = 'skipped'
  where sw.id = v_scheduled_workout_id
  returning sw.user_program_id into v_user_program_id;

  if v_user_program_id is not null and not exists (
    select 1
    from public.scheduled_workouts sw
    where sw.user_program_id = v_user_program_id
      and sw.status = 'scheduled'
  ) then
    update public.user_programs up
    set status = 'completed',
        completed_at = now(),
        updated_at = now()
    where up.id = v_user_program_id
      and up.user_id = v_user_id
      and up.status in ('active','paused');
  end if;

  return p_workout_session_id;
end;
$$;

revoke all on function public.abandon_workout(uuid) from public, anon;
grant execute on function public.abandon_workout(uuid) to authenticated;
