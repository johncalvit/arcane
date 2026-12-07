-- Let a GM see who has joined their campaign.
-- cm_select only returns your own membership row, so the "Pass to..." list showed
-- only players who already owned a character there.
-- Run in production and in grim-toll-test (after test-setup-patch3.sql). Safe to re-run.
drop policy if exists cm_select_gm on public.campaign_members;
create policy cm_select_gm on public.campaign_members for select
  using (campaign_id in (select id from public.campaigns where gm_id = auth.uid()));
