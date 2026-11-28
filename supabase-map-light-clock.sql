-- Clock lighting for maps: when true, the map is dark from 19:00 to 06:00 by the campaign game clock
-- (the GM cycles Always day / Always dark / Clock with the lighting button on the Maps & Notes tab).
-- Run in the Supabase SQL editor (test project first, then production). Safe to re-run.
-- Until it runs, the app still works; the Clock mode just is not saved.

alter table public.maps add column if not exists light_clock boolean not null default false;

select name, dark, light_clock from public.maps limit 10;
