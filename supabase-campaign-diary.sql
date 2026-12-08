-- Campaign Diary: notes shared by everyone in a campaign, stored as documents with scope 'diary'.
-- Everyone in the campaign (and its GM) can read and add entries; you can change or delete your own,
-- and the GM can change or delete any. Run in production and in grim-toll-test. Safe to re-run.
alter table public.documents add column if not exists author_name text;
alter table public.documents add column if not exists entry_date date;

alter table public.documents drop constraint if exists documents_scope_check;
alter table public.documents add constraint documents_scope_check
  check (scope in ('global', 'campaign', 'map', 'diary'));
alter table public.documents drop constraint if exists documents_scope_shape;
alter table public.documents add constraint documents_scope_shape check (
  (scope = 'global'   and campaign_id is null     and map_id is null) or
  (scope = 'campaign' and campaign_id is not null and map_id is null) or
  (scope = 'diary'    and campaign_id is not null and map_id is null) or
  (scope = 'map'      and campaign_id is not null and map_id is not null)
);

drop policy if exists diary_select on public.documents;
create policy diary_select on public.documents for select using (
  scope = 'diary' and (public.is_campaign_member(campaign_id)
    or exists (select 1 from public.campaigns c where c.id = campaign_id and c.gm_id = auth.uid()))
);
drop policy if exists diary_insert on public.documents;
create policy diary_insert on public.documents for insert with check (
  scope = 'diary' and created_by = auth.uid() and (public.is_campaign_member(campaign_id)
    or exists (select 1 from public.campaigns c where c.id = campaign_id and c.gm_id = auth.uid()))
);
drop policy if exists diary_update_own on public.documents;
create policy diary_update_own on public.documents for update
  using (scope = 'diary' and created_by = auth.uid() and public.is_campaign_member(campaign_id))
  with check (scope = 'diary' and created_by = auth.uid() and public.is_campaign_member(campaign_id));
drop policy if exists diary_delete_own on public.documents;
create policy diary_delete_own on public.documents for delete
  using (scope = 'diary' and created_by = auth.uid() and public.is_campaign_member(campaign_id));
drop policy if exists diary_gm on public.documents;
create policy diary_gm on public.documents for all
  using (scope = 'diary' and exists (select 1 from public.campaigns c where c.id = campaign_id and c.gm_id = auth.uid()))
  with check (scope = 'diary' and exists (select 1 from public.campaigns c where c.id = campaign_id and c.gm_id = auth.uid()));
