-- One shared rule set: every campaign plays on the newest PUBLISHED rules (core_rules). Edits made in GM Config
-- Mode go to this single draft, which only accounts in core_rules_owners can read or write; "Publish Core Rules"
-- turns the draft into the next published version.
--
-- Run once in the Supabase SQL editor (test project first, then production), after supabase-core-rules.sql.

create table if not exists public.core_rules_draft (
  id         integer primary key default 1 check (id = 1),  -- there is only ever one draft
  config     jsonb   not null,
  dirty      boolean not null default true,                 -- true = has changes that are not published
  updated_by uuid    references auth.users(id),
  updated_at timestamptz not null default now()
);

alter table public.core_rules_draft enable row level security;

drop policy if exists "Rules publishers manage the draft" on public.core_rules_draft;
create policy "Rules publishers manage the draft"
  on public.core_rules_draft for all
  to authenticated
  using (exists (select 1 from public.core_rules_owners o where o.user_id = auth.uid()))
  with check (exists (select 1 from public.core_rules_owners o where o.user_id = auth.uid()));

grant select, insert, update on public.core_rules_draft to authenticated;
grant select, insert, update, delete on public.core_rules_draft to service_role;
