-- Let a GM see the profile display names of the players in their campaign.
-- Returns names only (no email addresses), and nothing unless the caller is that campaign's GM.
-- Run in production and in grim-toll-test. Safe to re-run.
create or replace function public.campaign_member_names(cid uuid)
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select u.id, u.raw_user_meta_data->>'display_name'
  from auth.users u
  where exists (select 1 from public.campaigns c where c.id = cid and c.gm_id = auth.uid())
    and (u.id in (select m.user_id from public.campaign_members m where m.campaign_id = cid)
      or u.id in (select ch.user_id from public.characters ch where ch.campaign_id = cid)
      or u.id in (select ch.user_id from public.characters ch
                  join public.campaign_characters cc on cc.character_id = ch.id where cc.campaign_id = cid));
$$;
revoke all on function public.campaign_member_names(uuid) from public, anon;
grant execute on function public.campaign_member_names(uuid) to authenticated;
