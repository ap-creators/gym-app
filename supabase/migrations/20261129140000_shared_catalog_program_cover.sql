-- Issue #141, second part: a program adopted from the catalog has no cover file. Its artwork
-- is the catalog's, found through programs.source_catalog_program_id, and a received copy
-- does not keep that link: it came without a picture.
--
-- Rule: a received copy of a catalog program shows the same catalog artwork.
--   * programs.cover_catalog_program_id names the catalog program whose artwork to show.
--     Accepting a share fills it from the sharer's program.
--   * It is only a picture. source_catalog_program_id stays empty, so the copy is an ordinary
--     own program: editable, deletable, and not "already adopted" for the catalog.
--   * A cover of the recipient's own (programs.cover_path) still takes precedence.
-- Programs accepted before this migration are repaired at the end of the file.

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

-- Programs accepted before this migration: take the catalog artwork of the sharer's program.
update public.programs rp
set cover_catalog_program_id = sharing_private.shared_program_catalog_cover(s.source_program_id, s.owner_id)
from public.program_share_receipts r
join public.program_shares s on s.code = r.share_code
where rp.id = r.received_program_id
  and rp.cover_catalog_program_id is null
  and rp.source_catalog_program_id is null
  and sharing_private.shared_program_catalog_cover(s.source_program_id, s.owner_id) is not null;
