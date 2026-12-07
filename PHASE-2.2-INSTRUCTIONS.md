# FoodShare Phase 2.2 — Founder Administration Dashboard

## Package contents
- `admin.html` — separate founder-only administration page.
- `assets/css/admin.css` — responsive dashboard styling.
- `assets/js/admin.js` — Supabase authentication, founder membership check, data views and NGO review actions.
- `supabase/migrations/20261207_founder_admin_read_access.sql` — founder-only read policies for profiles, food listings and food claims.
- Existing Phase 1 website files are included unchanged in this package.

## Deploy in this order

### 1. Confirm founder membership
Phase 2.1 creates `team_members`, but it does not automatically make anyone a founder. In Supabase SQL Editor, replace the email below with the exact email address used by the founder's FoodShare login, then run:

```sql
insert into public.team_members (user_id, team_role, is_active)
select id, 'founder', true
from auth.users
where lower(email) = lower('YOUR_FOUNDER_LOGIN_EMAIL')
on conflict (user_id) do update
set team_role = 'founder', is_active = true, updated_at = now();
```

Verify:

```sql
select tm.user_id, u.email, tm.team_role, tm.is_active
from public.team_members tm
join auth.users u on u.id = tm.user_id;
```

There must be one active `founder` row for the founder account. Do not assign `founder` to Ishayu.

### 2. Apply the Phase 2.2 SQL migration
Run the complete file:
`supabase/migrations/20261207_founder_admin_read_access.sql`

This only adds founder-only SELECT policies to `profiles`, `food_listings` and `food_claims`. It does not expose private pickup details and does not grant admin write access to those tables.

### 3. Upload website files to GitHub
Upload these new files while preserving the existing directory structure:
- `admin.html`
- `assets/css/admin.css`
- `assets/js/admin.js`

Do not replace `assets/js/config.js`. The admin page reuses the existing public Supabase URL and publishable/anon key from that file. Never place a Supabase service-role/secret key in browser code.

If you prefer a single upload, the ZIP contains the full Phase 1 website plus these new files and migration. Do not overwrite your existing `supabase/schema.sql` with a migration file.

### 4. Open the dashboard
After GitHub Pages publishes the changes, visit:
`https://lenscircle.github.io/foodshare-project/admin.html`

Sign in using the founder's existing FoodShare account.

## Dashboard features
- Overview counts for registered profiles, NGO applications, food listings and food requests.
- NGO application list with status filtering.
- Founder-only approve/reject using the existing Phase 2.1 `review_ngo_application` RPC.
- Private document links are generated as short-lived signed URLs.
- Read-only user, listing, claim and team directories.
- Private pickup details are never queried or displayed.

## Important limitations / next steps
- This dashboard assumes the Phase 2.1 migration was successfully applied.
- It also assumes the founder membership was provisioned as described above. If no founder membership exists, sign-in is denied.
- This phase does not yet provide team-member provisioning UI, donor verification, profile editing, account suspension, partnership CRM, or operational assignment tools. Those should be added with separate permission-checked RPCs and workflows rather than broad client-side table writes.
- The public signup flow is unchanged. NGO registration and document-upload UI will be delivered in the NGO onboarding frontend phase.
- Review actions require the authenticated user to be an active founder and use the Phase 2.1 RPC.
