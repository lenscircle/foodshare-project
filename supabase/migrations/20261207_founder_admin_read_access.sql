-- FoodShare Phase 2.2: Founder administration read access
-- Additive migration. Run after Phase 2.1 succeeded.
-- Grants founder-only read access to operational tables used by admin.html.
-- Does not grant write access to user profiles, listings, claims, or private pickup details.

begin;

drop policy if exists "Founder can view all profiles" on public.profiles;
create policy "Founder can view all profiles"
on public.profiles
for select
to authenticated
using (public.is_foodshare_founder());

drop policy if exists "Founder can view all food listings" on public.food_listings;
create policy "Founder can view all food listings"
on public.food_listings
for select
to authenticated
using (public.is_foodshare_founder());

drop policy if exists "Founder can view all food claims" on public.food_claims;
create policy "Founder can view all food claims"
on public.food_claims
for select
to authenticated
using (public.is_foodshare_founder());

commit;

-- Verify the policies:
-- select tablename, policyname, cmd
-- from pg_policies
-- where schemaname = 'public'
--   and policyname like 'Founder can view%'
-- order by tablename;
