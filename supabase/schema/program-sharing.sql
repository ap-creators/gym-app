-- A shared program is a snapshot invitation, not access to the owner's tables.
-- The one exception (issue #75): the recipient may read the private exercises of the program
-- they received, through exercise_access_grants. See
-- ../migrations/20261110120000_shared_program_exercise_access.sql for the rule and the repair of older shares.
-- The received program is a full copy, cover included (issue #141). SQL cannot copy a Storage
-- file, so the recipient's app copies the cover: see program_share_receipts.cover_source_path
-- below and ../migrations/20261129120000_shared_program_cover_and_details.sql.
-- A program adopted from the catalog has catalog artwork instead of a cover file: the copy
-- keeps a link to it in programs.cover_catalog_program_id
-- (../migrations/20261129140000_shared_catalog_program_cover.sql).
create table if not exists public.program_shares (
  code uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  source_program_id uuid not null references public.programs(id) on delete cascade,
  program_payload jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  revoked_at timestamptz,
  check (jsonb_typeof(program_payload) = 'object')
);
create index if not exists program_shares_owner_created_idx on public.program_shares(owner_id,created_at desc);
create index if not exists program_shares_program_idx on public.program_shares(source_program_id);
alter table public.program_shares enable row level security;
revoke all on public.program_shares from public, anon, authenticated;
grant select, insert, delete on public.program_shares to authenticated;
drop policy if exists program_shares_select_owner on public.program_shares;
create policy program_shares_select_owner on public.program_shares for select to authenticated
using (owner_id=(select auth.uid()));
drop policy if exists program_shares_insert_owner on public.program_shares;
create policy program_shares_insert_owner on public.program_shares for insert to authenticated
with check (owner_id=(select auth.uid()));
drop policy if exists program_shares_delete_owner on public.program_shares;
create policy program_shares_delete_owner on public.program_shares for delete to authenticated
using (owner_id=(select auth.uid()));

create table if not exists public.program_share_receipts (
  share_code uuid not null references public.program_shares(code) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  received_program_id uuid references public.programs(id) on delete set null,
  accepted_at timestamptz not null default now(),
  primary key(share_code,recipient_id)
);
create index if not exists program_share_receipts_recipient_idx on public.program_share_receipts(recipient_id,accepted_at desc);
alter table public.program_share_receipts enable row level security;
revoke all on public.program_share_receipts from public, anon, authenticated;
grant select on public.program_share_receipts to authenticated;
drop policy if exists program_share_receipts_select_own on public.program_share_receipts;
create policy program_share_receipts_select_own on public.program_share_receipts
for select to authenticated using (recipient_id=(select auth.uid()));

-- The sharer's cover file that the recipient's app still has to copy into the recipient's own
-- folder. While the mark is set, the recipient may read this one file.
-- claim_shared_program_cover clears it. Users cannot write receipts, so it cannot be forged.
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

-- Whoever received a program can read every exercise in it. Only accept_program_share writes here.
create table if not exists public.exercise_access_grants (
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  share_code uuid references public.program_shares(code) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (exercise_id, user_id)
);
create index if not exists exercise_access_grants_user_idx on public.exercise_access_grants(user_id);
alter table public.exercise_access_grants enable row level security;
revoke all on public.exercise_access_grants from public, anon, authenticated;
grant select on public.exercise_access_grants to authenticated;
grant all on public.exercise_access_grants to service_role;
drop policy if exists exercise_access_grants_select_own on public.exercise_access_grants;
create policy exercise_access_grants_select_own on public.exercise_access_grants
for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists exercises_read_shared_program on public.exercises;
create policy exercises_read_shared_program on public.exercises
for select to authenticated
using (
  owner_id is not null
  and exists (
    select 1 from public.exercise_access_grants g
    where g.exercise_id = exercises.id and g.user_id = (select auth.uid())
  )
);

drop policy if exists exercise_videos_select_shared_program on storage.objects;
create policy exercise_videos_select_shared_program on storage.objects
for select to authenticated
using (
  bucket_id = 'exercise-videos'
  and exists (
    select 1 from public.exercise_access_grants g
    join public.exercises e on e.id = g.exercise_id
    where g.user_id = (select auth.uid()) and e.video_path = objects.name
  )
);

drop policy if exists exercise_photos_select_shared_program on storage.objects;
create policy exercise_photos_select_shared_program on storage.objects
for select to authenticated
using (
  bucket_id = 'exercise-photos'
  and exists (
    select 1 from public.exercise_access_grants g
    join public.exercises e on e.id = g.exercise_id
    where g.user_id = (select auth.uid())
      and (e.photo_path = objects.name or objects.name = any(e.photo_paths))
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

-- Privileged invitation operations live outside the exposed Data API schema.
create schema if not exists sharing_private;
revoke all on schema sharing_private from public, anon;
grant usage on schema sharing_private to authenticated;

-- Restricted invitation lookup: no source table rows or JSON payload are returned.
create or replace function sharing_private.preview_program_share(p_code uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_share public.program_shares%rowtype;
  v_sender text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_share from public.program_shares
  where code=p_code and revoked_at is null and expires_at>now();
  if not found then raise exception 'Invitation not found or expired' using errcode='P0002'; end if;
  select coalesce(nullif(btrim(display_name),''),'Пользователь GYM') into v_sender
    from public.profiles where id=v_share.owner_id;
  return jsonb_build_object(
    'code',v_share.code,
    'name',v_share.program_payload->>'name',
    'description',v_share.program_payload->>'description',
    'sender_name',coalesce(v_sender,'Пользователь GYM'),
    'week_count',v_share.program_payload->>'week_count',
    'structure_mode',v_share.program_payload->>'structure_mode',
    'cycle_repeat_count',v_share.program_payload->>'cycle_repeat_count',
    'workout_count',(
      select coalesce(sum(jsonb_array_length(w->'workouts')),0)
      from jsonb_array_elements(v_share.program_payload->'weeks') w
    ),
    'expires_at',v_share.expires_at,
    'own_program',v_share.owner_id=auth.uid(),
    'already_accepted',exists(
      select 1 from public.program_share_receipts r
      where r.share_code=v_share.code and r.recipient_id=auth.uid() and r.received_program_id is not null
    )
  );
end;
$$;
revoke all on function sharing_private.preview_program_share(uuid) from public,anon,authenticated;
grant execute on function sharing_private.preview_program_share(uuid) to authenticated;
create or replace function public.preview_program_share(p_code uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select sharing_private.preview_program_share(p_code); $$;
revoke all on function public.preview_program_share(uuid) from public,anon,authenticated;
grant execute on function public.preview_program_share(uuid) to authenticated;

-- Gives the recipient read access to the private exercises of a program they received.
-- program_shares rows are inserted by their owner directly, so the payload is not trusted:
-- access is granted only to exercises the sharer owns or was granted.
create or replace function sharing_private.grant_shared_program_exercises(
  p_program_id uuid, p_sharer_id uuid, p_recipient_id uuid, p_share_code uuid
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  -- Payloads made before issue #75 carry only the name of a private exercise: link it to the
  -- exercise of that name the sharer owns or, for a program passed on, was granted.
  update public.program_workout_exercises pwe
  set exercise_id = (
    select e.id from public.exercises e
    where (
        e.owner_id = p_sharer_id
        or (e.owner_id is not null and exists (
          select 1 from public.exercise_access_grants g
          where g.exercise_id = e.id and g.user_id = p_sharer_id
        ))
      )
      and lower(btrim(e.name)) = lower(btrim(pwe.exercise_name_snapshot))
    order by (e.owner_id <> p_sharer_id), (e.status = 'retired'), e.created_at, e.id
    limit 1
  )
  where pwe.exercise_id is null
    and pwe.workout_id in (
      select w.id from public.program_workouts w
      join public.program_weeks pw on pw.id = w.week_id
      where pw.program_id = p_program_id
    )
    and exists (
      select 1 from public.exercises e
      where (
        e.owner_id = p_sharer_id
        or (e.owner_id is not null and exists (
          select 1 from public.exercise_access_grants g
          where g.exercise_id = e.id and g.user_id = p_sharer_id
        ))
      )
        and lower(btrim(e.name)) = lower(btrim(pwe.exercise_name_snapshot))
    );

  insert into public.exercise_access_grants(exercise_id, user_id, share_code)
  select distinct e.id, p_recipient_id, p_share_code
  from public.program_workout_exercises pwe
  join public.program_workouts w on w.id = pwe.workout_id
  join public.program_weeks pw on pw.id = w.week_id
  join public.exercises e on e.id = pwe.exercise_id
  where pw.program_id = p_program_id
    and e.owner_id is not null
    and e.owner_id <> p_recipient_id
    and (
      e.owner_id = p_sharer_id
      or exists (
        select 1 from public.exercise_access_grants g
        where g.exercise_id = e.id and g.user_id = p_sharer_id
      )
    )
  on conflict (exercise_id, user_id) do nothing;

  -- A forged payload may name a private exercise the sharer has no right to pass on.
  -- Such a row keeps its name and loses the link.
  update public.program_workout_exercises pwe
  set exercise_id = null,
      exercise_name_snapshot = coalesce(nullif(btrim(pwe.exercise_name_snapshot),''),'Упражнение')
  from public.exercises e
  where e.id = pwe.exercise_id
    and pwe.workout_id in (
      select w.id from public.program_workouts w
      join public.program_weeks pw on pw.id = w.week_id
      where pw.program_id = p_program_id
    )
    and e.owner_id is not null
    and e.owner_id <> p_recipient_id
    and not exists (
      select 1 from public.exercise_access_grants g
      where g.exercise_id = e.id and g.user_id = p_recipient_id
    );
end;
$$;
revoke all on function sharing_private.grant_shared_program_exercises(uuid,uuid,uuid,uuid) from public,anon,authenticated;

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

-- The catalog program whose artwork a received copy shows. It is only a picture:
-- source_catalog_program_id stays empty, so the copy is an ordinary own program.
alter table public.programs
  add column if not exists cover_catalog_program_id uuid references public.catalog_programs(id) on delete set null;
create index if not exists programs_cover_catalog_idx
  on public.programs (cover_catalog_program_id) where cover_catalog_program_id is not null;

-- The catalog artwork of the sharer's program: its own catalog source, or the artwork link of
-- a program the sharer received earlier. As with a cover file, the program must be the sharer's.
create or replace function sharing_private.shared_program_catalog_cover(p_program_id uuid, p_sharer_id uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select coalesce(p.source_catalog_program_id, p.cover_catalog_program_id)
  from public.programs p
  where p.id = p_program_id and p.owner_id = p_sharer_id;
$$;
revoke all on function sharing_private.shared_program_catalog_cover(uuid,uuid) from public,anon,authenticated;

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
  update public.programs
    set cover_catalog_program_id=sharing_private.shared_program_catalog_cover(v_share.source_program_id,v_share.owner_id)
    where id=v_new_program;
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
create or replace function public.accept_program_share(p_code uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select sharing_private.accept_program_share(p_code); $$;
revoke all on function public.accept_program_share(uuid) from public,anon,authenticated;
grant execute on function public.accept_program_share(uuid) to authenticated;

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
