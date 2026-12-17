-- Lets the GM put maps in their own order on the Maps tab.
-- Run in production and in grim-toll-test. Safe to re-run.
alter table public.maps add column if not exists sort_order integer not null default 0;
