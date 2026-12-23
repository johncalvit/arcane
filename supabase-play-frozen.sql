-- Frozen play setting: the GM stops players moving, casting and interacting (e.g. between game sessions).
--
-- Run in the Supabase SQL editor (test project first, then production). Safe to re-run.
-- Everyone in the campaign can read it (the existing campaign select policy); only the GM can change it
-- (the existing "GMs can update their campaigns" policy). Realtime already watches campaigns, so every screen updates.

alter table public.campaigns add column if not exists frozen boolean not null default false;

-- Check it.
select name, frozen from public.campaigns order by created_at desc limit 10;
