-- Limits who can delete pictures in the 'documents' bucket (help guide images and bug report screenshots).
-- Before this, ANY signed-in account could delete any of them. After it: only the account that uploaded a picture,
-- or a Core Rules owner (core_rules_owners), can.
--
-- Run once in the Supabase SQL Editor, on the test project and on production (check the project name first).
-- Needs supabase-core-rules.sql to have been run. Safe to run again.

drop policy if exists "Authenticated users can delete document images" on storage.objects;
drop policy if exists "Uploaders and owners delete document images" on storage.objects;
create policy "Uploaders and owners delete document images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'documents'
    and (
      owner_id = (select auth.uid())::text
      or exists (select 1 from public.core_rules_owners o where o.user_id = (select auth.uid()))
    )
  );

-- Check the result: the only DELETE (or ALL) row that mentions 'documents' should be the one above.
select policyname, cmd, roles, qual
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by cmd, policyname;
