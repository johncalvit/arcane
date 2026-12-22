-- Limits who can delete map pictures in the 'maps' bucket. The old "GM can delete maps" rule let ANY signed-in account
-- delete any of them. After this: only the account that uploaded a map, or a Core Rules owner (core_rules_owners), can.
--
-- Run once in the Supabase SQL Editor, on the test project and on production (check the project name first).
-- Needs supabase-core-rules.sql to have been run. Safe to run again.

drop policy if exists "GM can delete maps" on storage.objects;
drop policy if exists "Uploaders and owners delete maps" on storage.objects;
create policy "Uploaders and owners delete maps"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'maps'
    and (
      owner_id = (select auth.uid())::text
      or exists (select 1 from public.core_rules_owners o where o.user_id = (select auth.uid()))
    )
  );

-- Check the result: the DELETE rows should be the two "Uploaders and owners" ones.
select policyname, cmd, roles, qual
from pg_policies
where schemaname = 'storage' and tablename = 'objects' and cmd in ('DELETE', 'UPDATE', 'ALL')
order by cmd, policyname;
