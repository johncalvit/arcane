-- Pictures that belong to the game rules (species images today). Rules keep only a link to each picture, so
-- publishing Core Rules no longer copies every image.
--
-- Anyone can VIEW a picture by its link; only accounts listed in core_rules_owners can add one. Nobody can replace
-- or delete one through the app: each file is named after its contents, and older published rules still point at it.
--
-- Run once in the Supabase SQL editor (test project first, then production), after supabase-core-rules.sql.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('rules-art', 'rules-art', true, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
  on conflict (id) do nothing;

drop policy if exists "Rules publishers see rules pictures" on storage.objects;
create policy "Rules publishers see rules pictures"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'rules-art' and exists (select 1 from public.core_rules_owners o where o.user_id = auth.uid()));

drop policy if exists "Rules publishers add rules pictures" on storage.objects;
create policy "Rules publishers add rules pictures"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'rules-art' and exists (select 1 from public.core_rules_owners o where o.user_id = auth.uid()));
