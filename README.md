# Garmin Analytics MVP v0.1

A demonstrative, responsive MVP in English. Open `index.html` in a browser or publish the folder to a static hosting service (for example, Netlify or Vercel).

## What Works Now
- Responsive dark-mode dashboard for mobile and desktop.
- Demonstration data for running, cycling, hiking, swimming, and gym/fitness activities.
- KPIs calculated from the displayed activities.
- Sport filtering and activity search.
- Modal with Garmin connection steps.

## What Is Not Active Yet
Real authentication, persistent storage, Garmin synchronization, and OAuth are not available yet. The interface data is fictitious. Do not enter your Garmin password. Real connection requires approved Garmin access and server-side callback implementation.

## Database
`supabase/schema.sql` defines the profile, activity, metric, and Garmin connection tables with Row Level Security. The policies allow access only to rows where `user_id = auth.uid()`. The administrator role does not bypass data isolation.

## Quick Publish
1. Upload the folder to a private GitHub repository.
2. Import the repository into Vercel or Netlify.
3. No environment variables are required for this static version.
4. For the next stage, create a Supabase project and run `supabase/schema.sql` in the SQL Editor.

## Next Steps
1. Supabase Auth: registration, authentication, password reset, and invitations.
2. PostgreSQL-powered dashboard with RLS tested for two users.
3. Garmin Personal API for the application owner's account.
4. Garmin Business API for external users, after Garmin approval.
5. Secure synchronization, token encryption, and auditing.

The Personal API is only for the personal account's data. The Business API and its permissions depend on Garmin approval and package selection. An administrator cannot view another user's private data.
