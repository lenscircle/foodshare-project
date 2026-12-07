## Phase 1 public-site upgrade

The Phase 1 refresh updates `index.html` and `assets/css/styles.css` only. Existing application logic, Supabase configuration, and database schema are preserved. No SQL migration is required for this phase.

### Safe manual deployment

1. Download a backup of the current repository before replacing files.
2. In GitHub, replace `index.html` with the updated file from this package.
3. Replace `assets/css/styles.css` with the updated stylesheet from this package.
4. Leave `assets/js/app.js`, `assets/js/config.js`, and `supabase/schema.sql` unchanged.
5. Commit the changes and wait for GitHub Pages to publish.
6. Test the homepage, mobile navigation, login, demo mode, food listing filters, donation form, request flow, and dashboards.

The new organisation CTAs reuse the existing signup and donation entry points. NGO self-registration is still self-declared in this MVP; the new page does not represent an NGO as verified. The impact counters continue to use the existing application data and no invented impact totals have been added.

# FoodShare — Project 01

A responsive community food-sharing web app built with HTML, CSS, vanilla JavaScript, Supabase and GitHub Pages.

## Current MVP features

- Public food-offer directory with search, category filter and sorting.
- Email/password account creation and login through Supabase Auth.
- Account roles: donor, recipient and NGO.
- Donor / NGO food-offer publishing form.
- Recipient / NGO request flow.
- User dashboard for food offers, requests and incoming requests.
- Donor approval / decline flow; approval reserves the listing atomically.
- Private contact / collection instructions are disclosed only to the donor and the collector whose request is approved.
- Mark a reserved or available offer as completed.
- Responsive desktop and mobile interface.
- Demo mode with clearly labelled sample data and browser-local activity.
- Supabase Row Level Security policies for the public database tables.

## 1. Configure Supabase

1. Create a Supabase project.
2. Open **SQL Editor** in the Supabase dashboard.
3. Run the complete contents of `supabase/schema.sql`.
4. Open **Project Settings → API** (or the **Connect** panel).
5. Copy the Project URL and the publishable key. The legacy `anon` key can also be used.
6. Open `assets/js/config.js` and replace the two placeholder values.

Example:

```js
window.FOODSHARE_CONFIG = {
  supabaseUrl: "https://YOUR-PROJECT.supabase.co",
  supabaseKey: "YOUR-PUBLISHABLE-OR-ANON-KEY"
};
```

**Security:** Never put a Supabase `secret` or `service_role` key in this browser application. Only the publishable key (or legacy anon key) belongs here. The SQL file enables RLS and uses policies to restrict data access.

## 2. Configure authentication

In Supabase **Authentication → URL Configuration**, set:

- Site URL: your GitHub Pages URL, for example `https://YOUR-USERNAME.github.io/foodshare/`.
- Redirect URLs: add that same URL.

For early testing, decide whether email confirmation should be enabled under **Authentication → Providers → Email**. With confirmation enabled, a new user must confirm their email before logging in.

## 3. Deploy to GitHub Pages

1. Create a GitHub repository named `foodshare`.
2. Upload the contents of this folder to the repository root. `index.html` must be at the root.
3. Open **Settings → Pages**.
4. Under Build and deployment, choose **Deploy from a branch**.
5. Select branch `main` and folder `/ (root)`, then Save.
6. Wait for GitHub Pages to publish the site. Set the final Pages URL as the Supabase Site URL and redirect URL.

If you use a repository name other than `foodshare`, update the Supabase URL configuration to the exact published URL.

## 4. Try demo mode first

The site works without Supabase in preview mode. It shows fictional sample listings and keeps demo activity in the current browser's local storage. Use **Join FoodShare → Explore with a demo account** to test posting offers, requesting food, approving requests and completing offers.

Demo mode is for interface testing only. Data stays in that browser and is not shared with other people. Connect Supabase before presenting it as a live service.

## 5. Food safety and privacy boundaries

FoodShare is a community coordination tool, not a food-safety certification service. The donor must accurately describe preparation time, ingredients, allergens, storage conditions and safe collection window. Collectors should check the details before accepting food and should not consume food if safety is uncertain.

Public listings should contain only a general area, not a home address or personal phone number. This MVP does not include an in-app chat. Donors can add a private contact method and collection instructions; these are stored separately and are disclosed only to the donor and a collector whose request is approved. NGO accounts are self-declared in this MVP and are not verified.

## File structure

```text
foodshare/
├── index.html
├── README.md
├── assets/
│   ├── css/
│   │   └── styles.css
│   └── js/
│       ├── config.js
│       └── app.js
└── supabase/
    └── schema.sql
```

## Known MVP limitations

- No payment or delivery functionality.
- No built-in chat or private contact exchange.
- No document verification for NGOs or donors.
- No food-safety inspection or independent verification of listing content.
- Dashboard approval flow is intended for small pilot use; a production launch should add operational review, abuse reporting, rate limiting and more extensive database tests.


## Founder administration (Phase 2.2)

After applying the Phase 2.2 founder-read migration and provisioning an active `founder` row in `team_members`, open `/admin.html` and sign in with the founder's existing FoodShare account. See `PHASE-2.2-INSTRUCTIONS.md` for deployment steps.
