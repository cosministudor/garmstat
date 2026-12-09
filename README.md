# Garmin Analytics MVP v0.1

A demonstrative, responsive MVP in English. Open `index.html` in a browser or publish the folder to a static hosting service (for example, Netlify or Vercel).

## What Works Now
- Responsive dark-mode dashboard for mobile and desktop.
- Demonstration data for running, cycling, hiking, swimming, and gym/fitness activities.
- KPIs calculated from the displayed activities.
- Sport filtering and activity search.
- Modal with Garmin connection steps.

## What Is Not Active Yet
Garmin synchronization requires the server-side Personal API key and a live bearer-token test. The interface data is fictitious until synchronization succeeds. Do not enter your Garmin password or Personal API key in the browser.

## Database
`supabase/schema.sql` defines the profile, activity, metric, and Garmin connection tables with Row Level Security. The policies allow access only to rows where `user_id = auth.uid()`. The administrator role does not bypass data isolation.

## Quick Publish
1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor.
2. Add the repository secrets described below under GitHub **Settings > Secrets and variables > Actions**.
3. Push to `main` or run the **Deploy to Vercel** workflow manually.
4. Create at least two test accounts, add activity rows for each account, and run `supabase/rls-test.sql` for the two-user isolation check.

### GitHub Actions Secrets
Add these repository secrets:

- `VERCEL_TOKEN`: Vercel account token.
- `VERCEL_ORG_ID`: Vercel team/user ID.
- `VERCEL_PROJECT_ID`: Vercel project ID for `garmstat`.
- `SUPABASE_URL`: `https://yamiuknitmbavwxdtbcb.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY`: the Supabase publishable key.
- `SUPABASE_ACCESS_TOKEN`: a Supabase personal access token beginning with `sbp_`. Create it at https://supabase.com/dashboard/account/tokens. Do not use the `sb_publishable_...` key here.

The workflow derives `yamiuknitmbavwxdtbcb` from `SUPABASE_URL`. Database migrations in `supabase/migrations/` are applied by GitHub Actions before each Vercel deployment. Never put the Supabase service-role key or a personal access token in `index.html`, Vercel public environment variables, or source code.

The publishable key is public and may be stored in GitHub Secrets, but it is passed as an environment variable at deployment time rather than committed to source. Never store a Supabase service-role key or Garmin client secret in GitHub Actions secrets for this static application; store those only in Supabase/Vercel server secret storage.

The browser configuration must use only the Supabase anon key. Never expose the service-role key in `index.html` or `app.js`.

## Garmin Personal API
The Personal API flow is implemented through `supabase/functions/garmin-oauth/index.ts`. Deploy it and configure these Supabase secrets:

- `GARMIN_PERSONAL_API_KEY`: the personal API key generated in Garmin Connect.

Do not configure OAuth client, redirect, or consumer-secret variables for this Personal API flow. The Personal API key is exchanged for a 24-hour bearer token in the Edge Function and is never sent to the browser.

The start action validates the signed-in Supabase user and exchanges the server-side Personal API key for a 24-hour Garmin bearer token. The sync action imports up to 50 activities from the previous 30 days into `activities`. The browser uses only the Supabase anon key and never receives the Garmin key or bearer token.

## Google Sign-In Setup
1. In Supabase, open **Authentication > Providers > Google** and enable Google.
2. Create Google OAuth credentials in Google Cloud and enter the Client ID and Client Secret in Supabase.
3. Add `https://yamiuknitmbavwxdtbcb.supabase.co/auth/v1/callback` as an authorized redirect URI in Google Cloud.
4. In Supabase **Authentication > URL Configuration**, allow `https://garmstat.vercel.app/` and `http://localhost:4173/`.

The dashboard Google button uses Supabase OAuth; it does not collect a Google password.

## Implemented
- Supabase registration, sign-in, Google OAuth, password reset, recovery password update, sign-out, and display-name metadata.
- PostgreSQL dashboard data for signed-in users with row-level isolation policies.
- Secure Garmin Personal API bearer-token exchange and activity synchronization prepared for server-side use.

## Next Steps
1. Deploy and test the Supabase schema with two real users.
2. Add `GARMIN_PERSONAL_API_KEY` to Supabase Edge Function secrets and test web authentication plus synchronization.
3. Garmin Business API for external users, after Garmin approval.
4. Secure activity synchronization, token refresh, and audit logging.

The Personal API is only for the personal account's data. The Business API and its permissions depend on Garmin approval and package selection. An administrator cannot view another user's private data.
