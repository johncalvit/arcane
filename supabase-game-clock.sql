-- Game clock: one campaign-wide time, in seconds since Day 1, 00:00.
--
-- Run in the Supabase SQL editor (test project first, then production). Safe to re-run.
-- The GM advances it from the clock in the play header (Pass time) and each combat round adds 3 seconds.
-- Everyone in the campaign can read it (the existing campaign select policy); only the GM can change it
-- (the existing "GMs can update their campaigns" policy). Realtime already watches campaigns, so every screen updates.
--
-- Every campaign starts at Day 1, 08:00; the GM can set the clock to any day and time.

alter table public.campaigns add column if not exists game_seconds bigint not null default 28800;

-- Check it.
select name, game_seconds, game_seconds / 86400 + 1 as day from public.campaigns order by created_at desc limit 10;
