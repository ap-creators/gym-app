-- Issue #204: progress photos are files in Supabase Storage, not text in a table.
--
-- A photo was kept whole, as a base64 line, in user_statistics_photos.image_data and in the
-- localStorage of the phone. Every opening of «Статистика» read all of them through the table,
-- megabytes of text, and the memory of the phone for them was small.
--
-- 1. A private bucket. A person's files lie in the folder named by their id, <user_id>/<file>,
--    and only that person reads, puts, replaces and removes them: the same rules as for avatars.
--    Nobody else gets a link, the anonymous role has no rule at all.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'progress-photos',
  'progress-photos',
  false,
  5242880,
  array['image/jpeg','image/png','image/webp']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "progress_photos_select_own" on storage.objects;
create policy "progress_photos_select_own" on storage.objects
for select to authenticated
using (
  bucket_id = 'progress-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "progress_photos_insert_own" on storage.objects;
create policy "progress_photos_insert_own" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'progress-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "progress_photos_update_own" on storage.objects;
create policy "progress_photos_update_own" on storage.objects
for update to authenticated
using (
  bucket_id = 'progress-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'progress-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "progress_photos_delete_own" on storage.objects;
create policy "progress_photos_delete_own" on storage.objects
for delete to authenticated
using (
  bucket_id = 'progress-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- 2. The table keeps what a photo is, its day and angle, and where its file lies. image_data
--    stays for the photos saved before: nothing is deleted here. The app of their owner moves
--    them to the bucket one by one when it next opens «Статистика», writes image_path and clears
--    image_data of the moved row; until then such a photo opens from image_data as before.
--    A version of the app from before this change goes on working: it writes image_data, and
--    the row is moved again by the new version.
alter table public.user_statistics_photos
  add column if not exists image_path text;
alter table public.user_statistics_photos
  alter column image_data drop not null;

-- A row is a photo: it has the picture itself or the place of its file.
alter table public.user_statistics_photos
  drop constraint if exists user_statistics_photos_picture_check;
alter table public.user_statistics_photos
  add constraint user_statistics_photos_picture_check
  check (image_data is not null or image_path is not null);

-- The file of a row lies in the folder of the person the row belongs to.
alter table public.user_statistics_photos
  drop constraint if exists user_statistics_photos_own_folder_check;
alter table public.user_statistics_photos
  add constraint user_statistics_photos_own_folder_check
  check (image_path is null or image_path like user_id::text || '/%');
