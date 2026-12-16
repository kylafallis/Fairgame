-- 31_storage_lockdown.sql
-- File storage: each person reaches only their own files.
--
-- Before: any signed-in user could read every file in student-docs, upload
-- anything there, and delete any file in any bucket (including the judging
-- score cards in resources).
--
-- After:
--   student-docs
--     upload/replace: only into your own folder
--         students/<your id>/...  (ambassadors and admins)
--         teachers/<your id>/...  (teachers and admins)
--     read: your own folder, any file whose documents row you can see
--           (documents RLS: owner, the student's ambassador or teacher, admins),
--           and admins
--     delete: your own folder, and admins
--     bucket: 10 MB per file, PDF / JPEG / PNG only (same as the upload forms)
--   resources
--     read: any signed-in user (unchanged)
--     upload/replace/delete: admins only
--
-- Revert: drop the policies created below and recreate the old four:
--   admin_delete_files (DELETE, authenticated, using true)
--   auth_read_own_docs (SELECT, authenticated, using bucket_id='student-docs')
--   auth_read_resources (SELECT, authenticated, using bucket_id='resources')
--   auth_upload_student_docs (INSERT, authenticated, check bucket_id='student-docs')
-- and: update storage.buckets set file_size_limit=null, allowed_mime_types=null
--      where id='student-docs';

drop policy if exists admin_delete_files       on storage.objects;
drop policy if exists auth_read_own_docs       on storage.objects;
drop policy if exists auth_upload_student_docs on storage.objects;
drop policy if exists auth_read_resources      on storage.objects;

drop policy if exists fg_docs_insert_own   on storage.objects;
drop policy if exists fg_docs_update_own   on storage.objects;
drop policy if exists fg_docs_select       on storage.objects;
drop policy if exists fg_docs_delete       on storage.objects;
drop policy if exists fg_res_select        on storage.objects;
drop policy if exists fg_res_admin_insert  on storage.objects;
drop policy if exists fg_res_admin_update  on storage.objects;
drop policy if exists fg_res_admin_delete  on storage.objects;

-- true when the object path is in the caller's own upload folder
create or replace function public.fg_storage_own_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and (storage.foldername(p_name))[2] = auth.uid()::text
     and (
       ((storage.foldername(p_name))[1] = 'students'
          and coalesce(public.fg_role(), '') in ('ambassador', 'admin'))
       or
       ((storage.foldername(p_name))[1] = 'teachers'
          and coalesce(public.fg_role(), '') in ('teacher', 'admin'))
     );
$$;
revoke all on function public.fg_storage_own_path(text) from public, anon;
grant execute on function public.fg_storage_own_path(text) to authenticated;

create policy fg_docs_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'student-docs' and public.fg_storage_own_path(name));

create policy fg_docs_update_own on storage.objects
  for update to authenticated
  using      (bucket_id = 'student-docs' and public.fg_storage_own_path(name))
  with check (bucket_id = 'student-docs' and public.fg_storage_own_path(name));

create policy fg_docs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'student-docs' and (
      public.fg_is_admin()
      or (storage.foldername(name))[2] = auth.uid()::text
      or exists (select 1 from public.documents d where d.storage_path = objects.name)
    )
  );

create policy fg_docs_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'student-docs' and (
      public.fg_is_admin() or (storage.foldername(name))[2] = auth.uid()::text
    )
  );

create policy fg_res_select on storage.objects
  for select to authenticated
  using (bucket_id = 'resources');

create policy fg_res_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'resources' and public.fg_is_admin());

create policy fg_res_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'resources' and public.fg_is_admin())
  with check (bucket_id = 'resources' and public.fg_is_admin());

create policy fg_res_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'resources' and public.fg_is_admin());

update storage.buckets
   set file_size_limit = 10485760,
       allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png']
 where id = 'student-docs';
