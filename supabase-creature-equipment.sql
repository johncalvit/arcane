-- Spawned monsters carry items (loot, and arrows that stuck in them). Safe to re-run; a no-op where the column exists.
alter table public.session_creatures add column if not exists equipment jsonb not null default '[]'::jsonb;
