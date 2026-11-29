-- Issue #141: a program received from another user came without its cover and without the
-- characteristics chosen in the editor (goal, frequency and the rest of programs.details).
--
-- Rule: the received program is a full independent copy, cover included.
--   * The share payload carries programs.details.
--   * A cover is a file in the private bucket program-covers, and SQL cannot copy a Storage
--     file. Accepting a share therefore only records which file to copy:
--     program_share_receipts.cover_source_path. While that mark is set, the recipient may read
--     this one file. Their app copies it into their own folder and calls
--     claim_shared_program_cover, which sets the cover and removes the mark together with the
--     read access.
--   * The copy belongs to the recipient: the sharer replacing or deleting their cover later
--     does not affect it.
--   * The private exercises of the program, with their photos and video, are already readable
--     by the recipient (issue #75, 20261110120000_shared_program_exercise_access.sql).
-- Programs accepted before this migration get the mark at the end of the file.

alter table public.program_share_receipts add column if not exists cover_source_path text;

drop policy if exists program_covers_select_shared_program on storage.objects;
create policy program_covers_select_shared_program on storage.objects
for select to authenticated
using (
  bucket_id = 'program-covers'
  and exists (
    select 1 from public.program_share_receipts r
    where r.recipient_id = (select auth.uid()) and r.cover_source_path = objects.name
  )
);

-- This runs as the authenticated owner, respecting all existing program RLS policies.
create or replace function public.create_program_share(p_program_id uuid)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  v_program public.programs%rowtype;
  v_payload jsonb;
  v_code uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_program from public.programs
    where id=p_program_id and owner_id=auth.uid() and status <> 'archived';
  if not found then raise exception 'Only the program owner can share it' using errcode='42501'; end if;

  select pg_catalog.jsonb_build_object(
    'name',v_program.name,
    'description',v_program.description,
    'week_count',v_program.week_count,
    'structure_mode',v_program.structure_mode,
    'cycle_repeat_count',v_program.cycle_repeat_count,
    'categories',pg_catalog.to_jsonb(v_program.categories),
    'training_place',v_program.training_place,
    'equipment',v_program.equipment,
    'level',v_program.level,
    'details',v_program.details,
    'schedule_mode',v_program.schedule_mode,
    'weeks',coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'workouts',coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'name',w.name,
                'rest_days_after',w.rest_days_after,
                'exercises',coalesce((
                  select jsonb_agg(
                    jsonb_build_object(
                      -- ex.id is null when the sharer cannot read the exercise themself.
                      'exercise_id',ex.id,
                      'exercise_name_snapshot',coalesce(nullif(pwe.exercise_name_snapshot,''),ex.name),
                      'prescription_snapshot',pwe.prescription_snapshot,
                      'sets',coalesce((
                        select jsonb_agg(jsonb_build_object('reps',s.reps) order by s.set_number)
                        from public.program_exercise_sets s where s.workout_exercise_id=pwe.id
                      ),'[]'::jsonb)
                    ) order by pwe.position
                  )
                  from public.program_workout_exercises pwe
                  left join public.exercises ex on ex.id=pwe.exercise_id
                  where pwe.workout_id=w.id
                ),'[]'::jsonb)
              ) order by w.position
            ) from public.program_workouts w where w.week_id=pw.id
          ),'[]'::jsonb)
        ) order by pw.position
      ) from public.program_weeks pw where pw.program_id=v_program.id
    ),'[]'::jsonb)
  ) into v_payload;
  if pg_catalog.jsonb_array_length(v_payload->'weeks')=0 then
    raise exception 'Cannot share an empty program' using errcode='22023';
  end if;
  insert into public.program_shares(owner_id,source_program_id,program_payload)
  values(auth.uid(),p_program_id,v_payload) returning code into v_code;
  return v_code;
end;
$$;
revoke all on function public.create_program_share(uuid) from public,anon,authenticated;
grant execute on function public.create_program_share(uuid) to authenticated;

-- The cover file a recipient may copy. program_shares rows are inserted by their owner
-- directly, so neither the row nor the program is trusted: the program must belong to the
-- sharer, and the file must exist in the sharer's own folder.
create or replace function sharing_private.shared_program_cover_source(p_program_id uuid, p_sharer_id uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select p.cover_path from public.programs p
  where p.id = p_program_id and p.owner_id = p_sharer_id
    and p.cover_path like p_sharer_id::text || '/%'
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'program-covers' and o.name = p.cover_path
    );
$$;
revoke all on function sharing_private.shared_program_cover_source(uuid,uuid) from public,anon,authenticated;

-- Atomic and idempotent import: each recipient gets their own editable program.
create or replace function sharing_private.accept_program_share(p_code uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_share public.program_shares%rowtype;
  v_existing uuid;
  v_new_program uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_share from public.program_shares
    where code=p_code and revoked_at is null and expires_at>now()
    for update;
  if not found then raise exception 'Invitation not found or expired' using errcode='P0002'; end if;
  if v_share.owner_id=auth.uid() then raise exception 'Cannot accept your own invitation' using errcode='22023'; end if;
  select received_program_id into v_existing from public.program_share_receipts
    where share_code=p_code and recipient_id=auth.uid();
  if v_existing is not null then return v_existing; end if;
  v_new_program:=public.create_program_with_schedule(v_share.program_payload);
  -- The program RPC does not take details. Keep only the fields the editor knows, as text.
  if jsonb_typeof(v_share.program_payload->'details')='object' then
    update public.programs set details=coalesce((
      select jsonb_object_agg(d.key,btrim(d.value #>> '{}'))
      from jsonb_each(v_share.program_payload->'details') d
      where d.key in ('goal','duration','frequency','estimated_time','schedule','rest','progression','warmup','cooldown')
        and jsonb_typeof(d.value)='string' and btrim(d.value #>> '{}')<>''
    ),'{}'::jsonb)
    where id=v_new_program;
  end if;
  perform sharing_private.grant_shared_program_exercises(v_new_program,v_share.owner_id,auth.uid(),p_code);
  insert into public.program_share_receipts(share_code,recipient_id,received_program_id,cover_source_path)
    values(p_code,auth.uid(),v_new_program,
      sharing_private.shared_program_cover_source(v_share.source_program_id,v_share.owner_id))
    on conflict (share_code,recipient_id)
    do update set received_program_id=excluded.received_program_id,accepted_at=now(),
      cover_source_path=excluded.cover_source_path;
  return v_new_program;
end;
$$;
revoke all on function sharing_private.accept_program_share(uuid) from public,anon,authenticated;
grant execute on function sharing_private.accept_program_share(uuid) to authenticated;

-- Ends the copying of a received cover. p_cover_path is the copy the recipient's app made in
-- their own folder, or null when it could not make one. Returns true only when that copy
-- became the cover; on false the app deletes the copy.
-- With null the mark stays while the sharer's file still exists, so the app retries later.
create or replace function sharing_private.claim_shared_program_cover(p_share_code uuid, p_cover_path text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_receipt public.program_share_receipts%rowtype;
  v_program public.programs%rowtype;
  v_claimed boolean := false;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_receipt from public.program_share_receipts
    where share_code=p_share_code and recipient_id=auth.uid() and cover_source_path is not null
    for update;
  if not found then return false; end if;
  select * into v_program from public.programs
    where id=v_receipt.received_program_id and owner_id=auth.uid()
    for update;
  -- A deleted program or a cover the recipient already chose leaves nothing to copy.
  if found and v_program.cover_path is null then
    if p_cover_path is null then
      if exists (
        select 1 from storage.objects o
        where o.bucket_id='program-covers' and o.name=v_receipt.cover_source_path
      ) then return false; end if;
    else
      if p_cover_path not like auth.uid()::text || '/' || v_program.id::text || '/%'
        or not exists (
          select 1 from storage.objects o
          where o.bucket_id='program-covers' and o.name=p_cover_path
        ) then
        raise exception 'Invalid cover path' using errcode='22023';
      end if;
      update public.programs set cover_path=p_cover_path where id=v_program.id;
      v_claimed:=true;
    end if;
  end if;
  update public.program_share_receipts set cover_source_path=null
    where share_code=p_share_code and recipient_id=auth.uid();
  return v_claimed;
end;
$$;
revoke all on function sharing_private.claim_shared_program_cover(uuid,text) from public,anon,authenticated;
grant execute on function sharing_private.claim_shared_program_cover(uuid,text) to authenticated;
create or replace function public.claim_shared_program_cover(p_share_code uuid, p_cover_path text)
returns boolean language sql security invoker set search_path = ''
as $$ select sharing_private.claim_shared_program_cover(p_share_code,p_cover_path); $$;
revoke all on function public.claim_shared_program_cover(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_shared_program_cover(uuid,text) to authenticated;

-- Programs accepted before this migration: mark the sharer's current cover for copying.
-- The recipient's app copies it the next time it loads their programs.
update public.program_share_receipts r
set cover_source_path = sharing_private.shared_program_cover_source(s.source_program_id, s.owner_id)
from public.program_shares s, public.programs p
where s.code = r.share_code
  and p.id = r.received_program_id
  and p.cover_path is null
  and r.cover_source_path is null;
