-- FoodShare initial database schema
-- Run this entire script in Supabase Dashboard > SQL Editor.
-- Browser access uses only a publishable/anon key protected by RLS.
-- NEVER put a Supabase secret/service_role key in frontend code.

create extension if not exists pgcrypto;
grant usage on schema public to anon, authenticated;

-- 1) Profiles: one account record per authenticated user.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Community member',
  role text not null default 'recipient' check (role in ('donor', 'recipient', 'ngo')),
  organization_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) Public food listing. Use only a general pickup area here.
create table if not exists public.food_listings (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 90),
  description text not null check (char_length(description) between 5 and 700),
  food_type text not null check (food_type in ('prepared', 'produce', 'bakery', 'packaged', 'other')),
  quantity text not null check (char_length(quantity) between 1 and 50),
  servings integer check (servings is null or servings between 1 and 10000),
  pickup_area text not null check (char_length(pickup_area) between 2 and 90),
  pickup_window text not null check (char_length(pickup_window) between 2 and 100),
  expires_at timestamptz not null,
  status text not null default 'available' check (status in ('available', 'reserved', 'completed', 'expired', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint food_listing_expiry_after_create check (expires_at > created_at)
);

-- 3) Food requests.
create table if not exists public.food_claims (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.food_listings(id) on delete cascade,
  claimant_id uuid not null references public.profiles(id) on delete cascade,
  message text check (message is null or char_length(message) <= 400),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Allow a user to submit another request if an earlier request was rejected.
alter table public.food_claims drop constraint if exists one_active_request_per_user_listing;
create unique index if not exists food_claims_one_active_request_uidx
  on public.food_claims (listing_id, claimant_id)
  where status in ('pending', 'approved');

-- 4) Private pickup details. Only the donor and approved collector can read these.
create table if not exists public.food_listing_private (
  listing_id uuid primary key references public.food_listings(id) on delete cascade,
  donor_id uuid not null references public.profiles(id) on delete cascade,
  contact_method text not null check (char_length(contact_method) between 3 and 120),
  pickup_instructions text check (pickup_instructions is null or char_length(pickup_instructions) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists food_listings_status_expiry_created_idx
  on public.food_listings (status, expires_at, created_at desc);
create index if not exists food_listings_donor_id_idx
  on public.food_listings (donor_id);
create index if not exists food_claims_claimant_id_idx
  on public.food_claims (claimant_id);
create index if not exists food_claims_listing_id_idx
  on public.food_claims (listing_id);
create index if not exists food_listing_private_donor_id_idx
  on public.food_listing_private (donor_id);

-- Automatically create a profile after Supabase Auth creates a user.
create or replace function public.handle_new_foodshare_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  chosen_role text;
begin
  chosen_role := coalesce(new.raw_user_meta_data ->> 'role', 'recipient');
  if chosen_role not in ('donor', 'recipient', 'ngo') then
    chosen_role := 'recipient';
  end if;

  insert into public.profiles (id, full_name, role, organization_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), 'Community member'),
    chosen_role,
    nullif(new.raw_user_meta_data ->> 'organization_name', '')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
revoke all on function public.handle_new_foodshare_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_foodshare on auth.users;
create trigger on_auth_user_created_foodshare
after insert on auth.users
for each row execute procedure public.handle_new_foodshare_user();

-- Helper keeps reserved listings visible only to the collector whose request was approved.
-- SECURITY DEFINER is narrowly scoped to this read-only existence check.
create or replace function public.can_view_reserved_food(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.food_claims c
    where c.listing_id = p_listing_id
      and c.claimant_id = (select auth.uid())
      and c.status = 'approved'
  );
$$;
revoke all on function public.can_view_reserved_food(uuid) from public, anon;
grant execute on function public.can_view_reserved_food(uuid) to authenticated;

-- Enable RLS on all exposed application tables.
alter table public.profiles enable row level security;
alter table public.food_listings enable row level security;
alter table public.food_claims enable row level security;
alter table public.food_listing_private enable row level security;

-- Least-privilege grants.
revoke all on table public.profiles from anon, authenticated;
revoke all on table public.food_listings from anon, authenticated;
revoke all on table public.food_claims from anon, authenticated;
revoke all on table public.food_listing_private from anon, authenticated;

grant select on table public.profiles to authenticated;
grant select on table public.food_listings to anon, authenticated;
grant insert (donor_id, title, description, food_type, quantity, servings, pickup_area, pickup_window, expires_at, status)
  on table public.food_listings to authenticated;
grant update (status, updated_at) on table public.food_listings to authenticated;
grant delete on table public.food_listings to authenticated;
grant select on table public.food_claims to authenticated;
grant insert (listing_id, claimant_id, message, status) on table public.food_claims to authenticated;
grant update (status, updated_at) on table public.food_claims to authenticated;
grant select, insert, update on table public.food_listing_private to authenticated;

-- Profiles: each user can read only their own profile.
drop policy if exists "Users can read own FoodShare profile" on public.profiles;
create policy "Users can read own FoodShare profile"
on public.profiles for select to authenticated
using ((select auth.uid()) = id);

-- Anonymous visitors can see available, non-expired offers only.
drop policy if exists "Anonymous visitors can view available food" on public.food_listings;
create policy "Anonymous visitors can view available food"
on public.food_listings for select to anon
using (status = 'available' and expires_at > now());

-- Authenticated users can see available offers, their own offers, and reserved offers
-- only when their own request for that listing has been approved.
drop policy if exists "Members can view permitted food offers" on public.food_listings;
create policy "Members can view permitted food offers"
on public.food_listings for select to authenticated
using (
  (status = 'available' and expires_at > now())
  or donor_id = (select auth.uid())
  or (status = 'reserved' and public.can_view_reserved_food(id))
);

-- Only donor / NGO profiles can publish offers.
drop policy if exists "Donors and NGOs can create food offers" on public.food_listings;
create policy "Donors and NGOs can create food offers"
on public.food_listings for insert to authenticated
with check (
  donor_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('donor', 'ngo')
  )
  and status = 'available'
  and expires_at > now()
);

-- A donor can update only their own offer status.
drop policy if exists "Donors can update their own food offers" on public.food_listings;
create policy "Donors can update their own food offers"
on public.food_listings for update to authenticated
using (donor_id = (select auth.uid()))
with check (donor_id = (select auth.uid()));

drop policy if exists "Donors can delete their own food offers" on public.food_listings;
create policy "Donors can delete their own food offers"
on public.food_listings for delete to authenticated
using (donor_id = (select auth.uid()));

-- Claimants can read their requests; donors can read requests for their listings.
drop policy if exists "Claimants and listing donors can view requests" on public.food_claims;
create policy "Claimants and listing donors can view requests"
on public.food_claims for select to authenticated
using (
  claimant_id = (select auth.uid())
  or exists (
    select 1 from public.food_listings l
    where l.id = food_claims.listing_id and l.donor_id = (select auth.uid())
  )
);

-- Recipient / NGO can request an available offer, but not their own.
drop policy if exists "Recipients and NGOs can request available offers" on public.food_claims;
create policy "Recipients and NGOs can request available offers"
on public.food_claims for insert to authenticated
with check (
  claimant_id = (select auth.uid())
  and status = 'pending'
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('recipient', 'ngo')
  )
  and exists (
    select 1 from public.food_listings l
    where l.id = food_claims.listing_id
      and l.status = 'available'
      and l.expires_at > now()
      and l.donor_id <> (select auth.uid())
  )
);

-- Only the donor of the listed food offer can change a request status.
drop policy if exists "Listing donors can update request status" on public.food_claims;
create policy "Listing donors can update request status"
on public.food_claims for update to authenticated
using (
  exists (
    select 1 from public.food_listings l
    where l.id = food_claims.listing_id and l.donor_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.food_listings l
    where l.id = food_claims.listing_id and l.donor_id = (select auth.uid())
  )
  and status in ('approved', 'rejected', 'withdrawn')
);

-- Private pickup data is visible only to the donor and the approved collector.
drop policy if exists "Donors and approved collectors can read private pickup details" on public.food_listing_private;
create policy "Donors and approved collectors can read private pickup details"
on public.food_listing_private for select to authenticated
using (
  donor_id = (select auth.uid())
  or exists (
    select 1 from public.food_claims c
    where c.listing_id = food_listing_private.listing_id
      and c.claimant_id = (select auth.uid())
      and c.status = 'approved'
  )
);

drop policy if exists "Donors can add private pickup details" on public.food_listing_private;
create policy "Donors can add private pickup details"
on public.food_listing_private for insert to authenticated
with check (
  donor_id = (select auth.uid())
  and exists (
    select 1 from public.food_listings l
    where l.id = food_listing_private.listing_id and l.donor_id = (select auth.uid())
  )
);

drop policy if exists "Donors can update private pickup details" on public.food_listing_private;
create policy "Donors can update private pickup details"
on public.food_listing_private for update to authenticated
using (donor_id = (select auth.uid()))
with check (donor_id = (select auth.uid()));

-- Atomically reserve the offer and approve a pending request.
create or replace function public.approve_food_claim(p_claim_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  target_listing_id uuid;
begin
  select c.listing_id into target_listing_id
  from public.food_claims c
  join public.food_listings l on l.id = c.listing_id
  where c.id = p_claim_id
    and c.status = 'pending'
    and l.donor_id = (select auth.uid())
    and l.status = 'available'
    and l.expires_at > now()
  for update of l;

  if target_listing_id is null then
    raise exception 'This request is no longer available to approve.';
  end if;

  update public.food_listings
  set status = 'reserved', updated_at = now()
  where id = target_listing_id and donor_id = (select auth.uid()) and status = 'available';

  if not found then
    raise exception 'This food offer has already been reserved or changed.';
  end if;

  update public.food_claims
  set status = 'approved', updated_at = now()
  where id = p_claim_id and listing_id = target_listing_id and status = 'pending';

  if not found then
    raise exception 'The request status changed. Refresh and try again.';
  end if;
end;
$$;
revoke all on function public.approve_food_claim(uuid) from public, anon;
grant execute on function public.approve_food_claim(uuid) to authenticated;

-- Important operating notes:
-- 1. Public listings contain only a general pickup area and public food description.
-- 2. Exact pickup contact / instructions live in food_listing_private and are disclosed
--    only after the donor approves a specific request.
-- 3. NGO accounts are self-declared in this MVP; no independent verification is included.
