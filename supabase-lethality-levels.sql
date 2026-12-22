-- Moves every Lethality II technique to level 3 and every Lethality III to level 5, in the rules DRAFT only.
-- Players see nothing until you click Publish Core Rules.
--
-- Close (or afterwards reload) any open Grim Toll tab so it cannot save the old draft back over this.
-- Run in the Supabase SQL Editor (check the project name first). Safe to run again.

update public.core_rules_draft d
set config = jsonb_set(
      d.config,
      '{techniques}',
      (select jsonb_agg(
         case
           when e.t->>'name' ~* 'Lethality III\s*$' then e.t || '{"minLevel": 5}'::jsonb
           when e.t->>'name' ~* 'Lethality II\s*$'  then e.t || '{"minLevel": 3}'::jsonb
           else e.t
         end
         order by e.ord)
       from jsonb_array_elements(d.config->'techniques') with ordinality as e(t, ord))
    ),
    dirty = true,
    updated_at = now()
where d.id = 1 and jsonb_typeof(d.config->'techniques') = 'array';

-- Check the result.
select t->>'name' as technique, t->>'minLevel' as level
from public.core_rules_draft d, jsonb_array_elements(d.config->'techniques') t
where d.id = 1 and t->>'name' ilike '%lethality%'
order by 1;
